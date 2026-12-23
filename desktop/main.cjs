/* eslint-disable @typescript-eslint/no-require-imports */
const { app, BrowserWindow, dialog, ipcMain, net, protocol, safeStorage, shell } = require("electron");
const { existsSync, mkdirSync, readdirSync } = require("node:fs");
const { readFile, readdir, stat, unlink, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join, normalize, relative, resolve, isAbsolute } = require("node:path");
const { pathToFileURL } = require("node:url");
const { createDesktopStorage } = require("./storage.cjs");
const { createModelManager } = require("./models.cjs");

const { parseBackup, serializeBackup, backupEntries, atomicWrite } = require("./library.cjs");
const APP_ID = "com.shiyue.journal";
const APP_ORIGIN = "shiyue://app";
const smokeMode = process.argv.includes("--smoke") || process.env.SHIYUE_DESKTOP_SMOKE === "1";
const smokeExpectPersistence = process.env.SHIYUE_SMOKE_EXPECT_PERSISTED === "1";
const smokeTestCutout = process.env.SHIYUE_SMOKE_TEST_CUTOUT === "1";
const rendererRoot = resolve(__dirname, "..", "desktop-dist");
const smokeUserDataPath = process.env.SHIYUE_SMOKE_USER_DATA
  ? resolve(process.env.SHIYUE_SMOKE_USER_DATA)
  : join(tmpdir(), `shiyue-app-smoke-${process.pid}`);

if (smokeMode) {
  mkdirSync(smokeUserDataPath, { recursive: true });
  app.setPath("userData", smokeUserDataPath);
}

protocol.registerSchemesAsPrivileged([{
  scheme: "shiyue",
  privileges: {
    standard: true,
    secure: true,
    supportFetchAPI: true,
    corsEnabled: true,
    stream: true,
  },
}]);

app.setAppUserModelId(APP_ID);
const hasLock = app.requestSingleInstanceLock();
if (!hasLock) app.quit();

let mainWindow = null;
let storage = null;
let models = null;
let smokeTimeout = null;

function finishSmoke(exitCode) {
  if (smokeTimeout) clearTimeout(smokeTimeout);
  smokeTimeout = null;
  if (storage) {
    storage.close();
    storage = null;
  }
  app.exit(exitCode);
}

function isTrustedFrame(event) {
  const url = event.senderFrame?.url ?? "";
  return event.senderFrame === mainWindow?.webContents.mainFrame && url === APP_ORIGIN + "/";
}

function registerStorageHandlers() {
  ipcMain.handle("shiyue:storage:get", (event, key) => {
    if (!isTrustedFrame(event)) throw new Error("Untrusted desktop storage caller");
    return storage.readJournal(key);
  });
  ipcMain.handle("shiyue:storage:set", (event, key, value) => {
    if (!isTrustedFrame(event)) throw new Error("Untrusted desktop storage caller");
    storage.writeJournal(key, value);
  });
  ipcMain.handle("shiyue:storage:save-all", trustedHandler(snapshot => storage.commit(backupEntries(snapshot))));
  ipcMain.handle("shiyue:storage:stats", (event) => {
    if (!isTrustedFrame(event)) throw new Error("Untrusted desktop storage caller");
    return storage.stats();
  });
}

function trustedHandler(handler) {
  return async (event, ...args) => {
    if (!isTrustedFrame(event)) throw new Error("Untrusted desktop caller");
    return handler(...args);
  };
}

function suggestedName(value, fallback, extension) {
  const base = typeof value === "string" ? value.replace(/[<>:\"/\\|?*\x00-\x1f]/g, "-").trim() : "";
  const normalized = (base || fallback).slice(0, 100).replace(/[. ]+$/g, "");
  return normalized.toLowerCase().endsWith(extension) ? normalized : `${normalized}${extension}`;
}

function decodePng(dataUrl) {
  if (typeof dataUrl !== "string" || !/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(dataUrl)) {
    throw new Error("Invalid PNG export payload");
  }
  const buffer = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  if (!buffer.length || buffer.length > 128 * 1024 * 1024) throw new Error("PNG export is too large");
  return buffer;
}

async function savePng({ dataUrl, name }) {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "导出手帐图片",
    defaultPath: suggestedName(name, "拾页手帐", ".png"),
    filters: [{ name: "PNG 图片", extensions: ["png"] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  atomicWrite(result.filePath, decodePng(dataUrl));
  return { canceled: false };
}

async function savePdf({ dataUrl, name }) {
  decodePng(dataUrl);
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "导出手帐 PDF",
    defaultPath: suggestedName(name, "拾页手帐", ".pdf"),
    filters: [{ name: "PDF 文档", extensions: ["pdf"] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  const temporaryHtml = join(tmpdir(), `shiyue-pdf-${process.pid}-${Date.now()}.html`);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4 portrait;margin:12mm}html,body{margin:0;background:#fff}body{height:100vh;display:grid;place-items:center}img{display:block;max-width:100%;max-height:273mm;object-fit:contain}</style></head><body><img src="${dataUrl}"></body></html>`;
  const pdfWindow = new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  try {
    await writeFile(temporaryHtml, html, "utf8");
    await pdfWindow.loadFile(temporaryHtml);
    await pdfWindow.webContents.executeJavaScript("document.querySelector('img').decode()", true);
    const pdf = await pdfWindow.webContents.printToPDF({ printBackground: true, pageSize: "A4" });
    atomicWrite(result.filePath, pdf);
    return { canceled: false };
  } finally {
    pdfWindow.destroy();
    await unlink(temporaryHtml).catch(() => undefined);
  }
}

async function saveBackup(value) {
  const serialized = serializeBackup(value);
  const date = new Date().toISOString().slice(0, 10);
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "备份全部手帐",
    defaultPath: `拾页手帐库备份-${date}.shiyue.json`,
    filters: [{ name: "拾页手帐备份", extensions: ["json"] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  atomicWrite(result.filePath, serialized);
  return { canceled: false };
}

async function loadBackup() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "恢复拾页手帐备份",
    properties: ["openFile"],
    filters: [{ name: "拾页手帐备份", extensions: ["json"] }],
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const file = result.filePaths[0];
  const info = await stat(file);
  if (info.size > 510 * 1024 * 1024) throw new Error("Backup too large");
  return { canceled: false, value: parseBackup(await readFile(file, "utf8")) };
}

function saveAutomaticBackup(value) {
  const backupRoot = join(app.getPath("userData"), "backups");
  mkdirSync(backupRoot, { recursive: true });
  const day = new Date().toLocaleDateString("sv-SE");
  const target = join(backupRoot, "auto-" + day + ".shiyue.json");
  if (existsSync(target)) return { ok: true, created: false };
  atomicWrite(target, serializeBackup(value));
  const backups = readdirSync(backupRoot)
    .filter((name) => /^auto-\d{4}-\d{2}-\d{2}\.shiyue\.json$/u.test(name))
    .sort()
    .reverse();
  for (const name of backups.slice(7)) void unlink(join(backupRoot, name)).catch(() => undefined);
  return { ok: true, created: true };
}

async function getSystemStatus() {
  const modelPath = join(__dirname, "assets", "models", "xrds", "isnet-general-onnx-int8", "onnx", "model_quantized.onnx");
  const backupRoot = join(app.getPath("userData"), "backups");
  const [modelInfo, backupNames] = await Promise.all([
    stat(modelPath).catch(() => null),
    readdir(backupRoot).catch(() => []),
  ]);
  return {
    version: app.getVersion(),
    dataPath: app.getPath("userData"),
    storage: storage.stats(),
    offlineCutoutModel: { available: Boolean(modelInfo?.isFile()), bytes: modelInfo?.size ?? 0 },
    automaticBackupCount: backupNames.filter((name) => /^auto-.*\.shiyue\.json$/u.test(name)).length,
  };
}

function registerDesktopHandlers() {
  ipcMain.handle("shiyue:models:get", trustedHandler(() => models.getSettings()));
  ipcMain.handle("shiyue:models:save", trustedHandler(async (input) => {
    try {
      return { ok: true, settings: await models.saveSettings(input) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "无法保存模型配置" };
    }
  }));
  ipcMain.handle("shiyue:models:test", trustedHandler((capability) => models.test(capability)));
  ipcMain.handle("shiyue:models:vision", trustedHandler((request) => models.vision(request)));
  ipcMain.handle("shiyue:models:plan", trustedHandler((request) => models.plan(request)));
  ipcMain.handle("shiyue:system:open-data", trustedHandler(async () => {
    const error = await shell.openPath(app.getPath("userData"));
    return { ok: !error, message: error || "" };
  }));
  ipcMain.handle("shiyue:system:status", trustedHandler(getSystemStatus));
  ipcMain.handle("shiyue:export:png", trustedHandler(savePng));
  ipcMain.handle("shiyue:export:pdf", trustedHandler(savePdf));
  ipcMain.handle("shiyue:backup:save", trustedHandler(saveBackup));
  ipcMain.handle("shiyue:backup:load", trustedHandler(loadBackup));
  ipcMain.handle("shiyue:backup:restore", trustedHandler(value => storage.restore(value)));
  ipcMain.handle("shiyue:trash:list", trustedHandler(() => storage.listTrash()));
  ipcMain.handle("shiyue:trash:recover", trustedHandler(id => storage.recover(id)));
  ipcMain.handle("shiyue:backup:auto", trustedHandler(saveAutomaticBackup));
}

async function registerAppProtocol() {
  const modelRoot = resolve(__dirname, "assets", "models");
  protocol.handle("shiyue", (request) => {
    const url = new URL(request.url);
    if (url.host !== "app") return new Response("Forbidden", { status: 403 });
    let pathname = decodeURIComponent(url.pathname || "/");
    if (pathname === "/") pathname = "/index.html";
    const normalizedPath = normalize(pathname.replace(/^\/+/, ""));
    const portablePath = normalizedPath.replace(/\\/g, "/");
    const servesModel = portablePath.startsWith("models/");
    const root = servesModel ? modelRoot : rendererRoot;
    const requestedPath = servesModel ? portablePath.slice("models/".length) : normalizedPath;
    let target = resolve(root, requestedPath);
    const relativePath = relative(root, target);
    if (relativePath.startsWith("..") || isAbsolute(relativePath)) {
      return new Response("Forbidden", { status: 403 });
    }
    if (!servesModel && !existsSync(target) && !normalizedPath.includes(".")) {
      target = join(rendererRoot, "index.html");
    }
    if (!existsSync(target)) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(target).toString());
  });
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1024,
    minHeight: 720,
    show: false,
    backgroundColor: "#f4eadf",
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: !smokeMode,
    },
  });
  let closing = false;
  window.on("close", event => {
    event.preventDefault();
    if (closing) return;
    closing = true;
    const contents = window.webContents;
    let timer;
    const flush = new Promise(resolve => {
      const done = (event, success) => {
        if (event && !isTrustedFrame(event)) return;
        clearTimeout(timer);
        ipcMain.removeListener("shiyue:flushed", done);
        resolve(success === true);
      };
      ipcMain.on("shiyue:flushed", done);
      timer = setTimeout(() => done(null, false), 15000);
      if (contents.isCrashed()) done(null, false);
      else contents.send("shiyue:flush");
    });
    flush.then(async ok => {
      if (smokeMode && !ok) return finishSmoke(1);
      if (!ok && (await dialog.showMessageBox(window, {
        type:"warning", message:"还有内容未能保存，退出会丢失未保存的修改。",
        buttons:["返回编辑","放弃未保存的修改并退出"], defaultId:0, cancelId:0,
      })).response === 0) {
        closing = false;
        contents.send("shiyue:resume");
        return;
      }
      window.destroy();
    });
  });
  if (!smokeMode) window.once("ready-to-show", () => window.show());
  window.webContents.on("will-navigate", (event, url) => {
    if (url !== APP_ORIGIN + "/") event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(`${APP_ORIGIN}/`)) event.preventDefault();
  });
  if (smokeMode) {
    window.webContents.once("did-finish-load", async () => {
      try {
        const transformerBundle = smokeTestCutout
          ? readdirSync(join(rendererRoot, "assets")).find((name) => /^transformers\.web-.*\.js$/u.test(name))
          : "";
        if (smokeTestCutout && !transformerBundle) throw new Error("Transformers bundle missing from desktop build");
        const result = await window.webContents.executeJavaScript(`(async () => {
          try {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          const bridge = window.shiyueDesktop;
          const key = "indexed-store:workspaces:main:guest";
          const previous = await bridge.storage.get(key);
          const title = document.querySelector(".page-title-input");
          if (!title || !previous?.books?.[0].pages?.[0].canvas?.objects?.length) throw Error("No saved page");
          const restored = previous.books[0].pages[0].title;
          if (!restored) throw Error("Empty page title");
          if (${smokeExpectPersistence} && previous.books[0].pages.flatMap(p=>p.canvas?.objects ?? []).filter(o=>o.journalAnchor).length !== 6) throw Error("Missing linked photos after restart");
          let denied = false;
          try { await bridge.storage.get("credentials:model-vision"); } catch { denied = true; }
          if (!denied) throw Error("Unexpected credential access");
          const modelSettings = await bridge.models.getSettings();
          await bridge.backup.saveAutomatic({ format: "shiyue-journal", version: 2, workspace: previous, materials: [], fonts: [] });
          const systemStatus = await bridge.system.getStatus();
          let offlineCutoutInference = true;
          if (${smokeTestCutout ? "true" : "false"}) {
            const transformers = await import(${JSON.stringify(transformerBundle ? `${APP_ORIGIN}/assets/${transformerBundle}` : `${APP_ORIGIN}/`)});
            transformers.env.allowRemoteModels = false;
            transformers.env.allowLocalModels = true;
            transformers.env.localModelPath = "./models/";
            transformers.env.backends.onnx.wasm.wasmPaths = new URL("./runtime/",location.href).href;
            transformers.env.backends.onnx.wasm.numThreads = 1;
            const remover = await transformers.pipeline("background-removal", "xrds/isnet-general-onnx-int8", { device: "wasm", dtype: "q8" });
            const testCanvas = document.createElement("canvas");
            testCanvas.width = 32;
            testCanvas.height = 32;
            const testContext = testCanvas.getContext("2d");
            testContext.fillStyle = "#f4efe6";
            testContext.fillRect(0, 0, 32, 32);
            testContext.fillStyle = "#7f8d67";
            testContext.fillRect(9, 5, 14, 23);
            const output = await remover(testCanvas.toDataURL("image/png"));
            const blob = await output.toBlob("image/png");
            offlineCutoutInference = blob.size > 0;
          }
          return {
            bridge: Boolean(bridge),
            rendered: Boolean(document.querySelector("canvas")),
            restored: restored === title.value,
            persistedAcrossRestart: ${smokeExpectPersistence ? "restored === '重开测试'" : "true"},
            models: Boolean(modelSettings?.vision?.model && modelSettings?.planner?.model),
            offlineModel: systemStatus?.offlineCutoutModel?.available === true && systemStatus.offlineCutoutModel.bytes > 40_000_000,
            offlineCutoutInference,
            automaticBackup: systemStatus?.automaticBackupCount === 1,
            title: document.title,
          };
          } catch (error) {
            return { smokeError: { message: error?.message ?? String(error), stack: error?.stack ?? "", name: error?.name ?? "" } };
          }
        })()`);
        if (result.smokeError) throw new Error(`Renderer smoke failed: ${JSON.stringify(result.smokeError)}`);
        if (!result.bridge || !result.rendered || !result.restored || !result.persistedAcrossRestart || !result.models || !result.offlineModel || !result.offlineCutoutInference || !result.automaticBackup) {
          throw new Error(`Desktop app smoke test failed: ${JSON.stringify(result)}`);
        }
        if (!smokeExpectPersistence) {
          const workflow = await window.webContents.executeJavaScript(`(async () => {
            const q = s=>document.querySelector(s);
            async function until(check,step) {
              for(let i=0;i<200;i++) {
                if(check()) return;
                await new Promise(resolve=>setTimeout(resolve,70));
              }
              throw Error(step + ": " + q(".journal-generation-message")?.innerText);
            }
            q('[aria-label="关闭设置"]')?.click();
            q(".auto-journal-tool").click();
            await until(()=>q(".auto-journal-photos"),"open");
            const img = new Image();
            img.src="./journal-life-contact-sheet.png";
            await img.decode();
            const dt = new DataTransfer();
            for(let i=0;i<6;i++){
              const c=document.createElement("canvas");
              c.width=i%2 ? 300:390;
              c.height=i%2 ? 390:300;
              c.getContext("2d").drawImage(img,(i%2)*img.width/2,(Math.floor(i/2)%2)*img.height/2,img.width/2,img.height/2,0,0,c.width,c.height);
              dt.items.add(new File([await new Promise(resolve=>c.toBlob(resolve))],i+".png",{type:"image/png"}));
            }
            const input=document.querySelectorAll('input[type="file"][multiple]')[1];
            input.files=dt.files;
            input.dispatchEvent(new Event("change",{bubbles:true}));
            await until(()=>document.querySelectorAll(".auto-photo-grid figure").length===6,"import");
            for(const el of [...document.querySelectorAll(".auto-smart-options input")].slice(1)) if(el.checked) el.click();
            q(".auto-generate-summary button").click();
            await until(()=>document.querySelectorAll(".plan-paper img").length===3,"previews");
            const choices=[...document.querySelectorAll(".auto-plan-grid button")];
            const selected=choices.find(el=>el.innerText.includes("2 页"));
            if(!selected) throw Error("Expected a spread");
            selected.click();
            await until(()=>document.querySelectorAll(".journal-proof img").length===2,"select");
            const proof = q(".journal-proof img").src;
            q(".auto-generate-summary button").click();
            await until(()=>!q(".auto-journal-photos"),"apply");
            const saved=await window.shiyueDesktop.storage.get("indexed-store:workspaces:main:guest");
            const pages=saved.books[0].pages;
            const all=pages.slice(0,2).flatMap(p=>p.canvas.objects);
            const anchors=all.filter(o=>o.journalAnchor);
            if(anchors.length!==6 || !pages[0].versions?.length || !anchors.every(a=>all.some(o=>o.text && o.journalLink===a.journalLink))) throw Error("Missing linked captions or version");
            const count = document.querySelectorAll(".page-item").length;
            q(".history-tool").click();
            await until(()=>document.querySelectorAll(".page-item").length === count-1 && !q(".history-tool-end").disabled,"undo spread");
            q(".history-tool-end").click();
            await until(()=>document.querySelectorAll(".page-item").length === count && !q(".history-tool").disabled,"redo spread");
            const surface = q(".upper-canvas");
            const rect = surface.getBoundingClientRect();
            const main = anchors[0];
            const point = (dx,dy)=>({bubbles:true,button:0,buttons:1,
              clientX:rect.left+(main.left+dx)*rect.width/620,clientY:rect.top+(main.top+dy)*rect.height/820});
            surface.dispatchEvent(new MouseEvent("mousedown",point(0,0)));
            document.dispatchEvent(new MouseEvent("mousemove",point(18,13)));
            document.dispatchEvent(new MouseEvent("mouseup",{...point(18,13),buttons:0}));
            await new Promise(resolve=>setTimeout(resolve,900));
            const moved=(await window.shiyueDesktop.storage.get("indexed-store:workspaces:main:guest")).books[0].pages[0].canvas.objects;
            const updated = moved.find(o=>o.journalAnchor && o.journalLink===main.journalLink);
            const dx=updated.left-main.left,dy=updated.top-main.top;
            if (Math.abs(dx)<5 || Math.abs(dy)<5) throw Error("Photo did not move");
            for(const [i,o] of pages[0].canvas.objects.entries()) {
              if(o.journalLink===main.journalLink && (Math.abs(moved[i].left-o.left-dx)>.1 || Math.abs(moved[i].top-o.top-dy)>.1)) throw Error("Unlinked layer: "+o.type);
            }
            return proof;
          })()`);
          if (!app.isPackaged) {
            const file=join(smokeUserDataPath,"proof.jpg");
            await writeFile(file,Buffer.from(workflow.split(",")[1],"base64"));
            console.log("Verified spread:",file);
          }
        }
        const { keys } = require("./library.cjs");
        const [workspace, materials, fonts] = keys.map(key=>storage.readJournal(key) ?? []);
        if (materials.length !== 6) throw Error("Missing materials");
        const serialized = serializeBackup({format:"shiyue-journal",version:2,workspace,materials,fonts});
        storage.restore(parseBackup(serialized));
        if (JSON.stringify(storage.readJournal(keys[0]))!==JSON.stringify(workspace) || !storage.listTrash().length) throw Error("Backup mismatch");
        console.log(`Desktop app smoke test passed: ${JSON.stringify(result)}`);
        await window.webContents.executeJavaScript(`(() => {
          const input = document.querySelector(".page-title-input");
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"重开测试");
          input.dispatchEvent(new Event("input",{bubbles:true}));
        })()`);
        window.close();
      } catch (error) {
        const diagnostic = error && typeof error === "object"
          ? Object.fromEntries(Object.getOwnPropertyNames(error).map((key) => [key, error[key]]))
          : { message: String(error) };
        console.error("Desktop app smoke error:", String(error), diagnostic.message ?? "", diagnostic.stack ?? "", JSON.stringify(diagnostic));
        finishSmoke(1);
      }
    });
    window.webContents.once("did-fail-load", (_event, code, description) => {
      console.error(`Desktop renderer failed to load (${code}): ${description}`);
      finishSmoke(1);
    });
  }
  void window.loadURL(`${APP_ORIGIN}/`);
  window.once("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });
  mainWindow = window;
}

app.on("second-instance", () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

app.whenReady().then(async () => {
  storage = createDesktopStorage(app.getPath("userData"));
  models = createModelManager({ storage, safeStorage });
  if (smokeMode) {
    models.plan = async request => ({
      ok: true, plan: {
        layoutStyle: "story", title:"收进周末的小事", notes:["想把这些寻常日子留得久一点。","下回还来这里坐一会儿。"],
        photos:request.photos.map(({id},i) => ({
          id,role:i === 0 ? "hero" : "support",
          caption:["玻璃瓶里的花开了，早上的光落在桌边。","小猫占了靠窗的好位置，眯着眼睛看我。","蛋糕最后一口，特意留给自己。","翻出旧相机，才发现还有几张没洗。"][i%4] + "我把今天的这一幕记在纸上，等过些日子再翻出来看，应该还会想起那时的心情。"
        }))
      }
    });
  }
  registerStorageHandlers();
  registerDesktopHandlers();
  await registerAppProtocol();
  require("electron").session.defaultSession.webRequest.onBeforeRequest(
    { urls:["http://*/*","https://*/*"] },
    (_details, callback) => callback({cancel:true}),
  );
  if (smokeMode) {
    smokeTimeout = setTimeout(() => {
      console.error("Desktop app smoke test timed out");
      finishSmoke(1);
    }, smokeTestCutout ? 180_000 : 45_000);
  }
  createWindow();
}).catch(error => {
  if (smokeMode) { console.error(error); finishSmoke(1); return; }
  dialog.showErrorBox("拾页启动失败", "无法打开本机手帐库。请先保留整个目录，检查磁盘空间与读写权限后重试。\n" + app.getPath("userData"));
  app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => {
  if (!storage) return;
  storage.close();
  storage = null;
});
