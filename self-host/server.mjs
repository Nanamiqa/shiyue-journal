import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, statSync } from "node:fs";
import { mkdir, rename, stat, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { dirname, extname, resolve, sep } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import worker from "../dist/server/index.js";

const scrypt = promisify(scryptCallback);
const ROOT_DIR = fileURLToPath(new URL("../", import.meta.url));
const CLIENT_DIR = resolve(ROOT_DIR, "dist/client");
const DATA_DIR = resolve(process.env.DATA_DIR || resolve(ROOT_DIR, "data"));
const OBJECTS_DIR = resolve(DATA_DIR, "objects");
const DB_PATH = resolve(DATA_DIR, "shiyue.sqlite");
const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE = "shiyue_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_AUTH_BODY = 16 * 1024;
const MAX_OBJECT_BYTES = 96 * 1024 * 1024;
const ALLOW_REGISTRATION = !["0", "false", "no"].includes((process.env.ALLOW_REGISTRATION || "true").toLowerCase());

if (!existsSync(CLIENT_DIR)) {
  throw new Error("没有找到 dist/client，请先运行 npm run build");
}
mkdirSync(OBJECTS_DIR, { recursive: true });

const sqlite = new DatabaseSync(DB_PATH);
sqlite.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY NOT NULL,
    email TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id_hash TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);
  CREATE TABLE IF NOT EXISTS journal_backups (
    owner_id TEXT PRIMARY KEY NOT NULL,
    object_key TEXT NOT NULL,
    revision INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    byte_size INTEGER NOT NULL,
    etag TEXT NOT NULL
  );
`);
sqlite.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());

function createD1Adapter(database) {
  return {
    prepare(sql) {
      const statement = database.prepare(sql);
      let values = [];
      const prepared = {
        bind(...nextValues) {
          values = nextValues;
          return prepared;
        },
        async first() {
          return statement.get(...values) ?? null;
        },
        async all() {
          return { success: true, results: statement.all(...values) };
        },
        async run() {
          const result = statement.run(...values);
          return {
            success: true,
            meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) },
          };
        },
      };
      return prepared;
    },
    async exec(sql) {
      database.exec(sql);
      return { count: 0, duration: 0 };
    },
    async batch(statements) {
      return Promise.all(statements.map((statement) => statement.all()));
    },
  };
}

function safeObjectPath(key) {
  const normalized = key.replaceAll("\\", "/");
  if (!normalized || normalized.startsWith("/") || normalized.split("/").includes("..")) {
    throw new Error("Invalid object key");
  }
  const path = resolve(OBJECTS_DIR, normalized);
  if (!path.startsWith(`${OBJECTS_DIR}${sep}`)) throw new Error("Invalid object key");
  return path;
}

function createR2Adapter() {
  return {
    async put(key, value) {
      const target = safeObjectPath(key);
      const temporary = `${target}.${randomUUID()}.tmp`;
      await mkdir(dirname(target), { recursive: true });
      const digest = createHash("sha256");
      let writtenBytes = 0;
      const hasher = new Transform({
        transform(chunk, _encoding, callback) {
          writtenBytes += chunk.length;
          if (writtenBytes > MAX_OBJECT_BYTES) return callback(new Error("Object exceeds the 96 MB storage limit"));
          digest.update(chunk);
          callback(null, chunk);
        },
      });
      const source = value instanceof ReadableStream
        ? Readable.fromWeb(value)
        : Readable.from(Buffer.isBuffer(value) ? value : Buffer.from(value));
      try {
        await pipeline(source, hasher, createWriteStream(temporary, { flags: "wx" }));
        await rename(temporary, target);
      } catch (error) {
        await unlink(temporary).catch(() => undefined);
        throw error;
      }
      const file = await stat(target);
      return { key, size: file.size, etag: digest.digest("hex") };
    },
    async get(key) {
      const target = safeObjectPath(key);
      try {
        const file = await stat(target);
        if (!file.isFile()) return null;
        return {
          key,
          size: file.size,
          body: Readable.toWeb(createReadStream(target)),
        };
      } catch (error) {
        if (error?.code === "ENOENT") return null;
        throw error;
      }
    },
    async delete(key) {
      await unlink(safeObjectPath(key)).catch((error) => {
        if (error?.code !== "ENOENT") throw error;
      });
    },
  };
}

const MIME_TYPES = new Map([
  [".css", "text/css; charset=utf-8"],
  [".gif", "image/gif"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".map", "application/json; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".wasm", "application/wasm"],
  [".webp", "image/webp"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
]);

async function fetchStaticAsset(request) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const relative = pathname.replace(/^\/+/, "");
  if (!relative) return new Response("Not found", { status: 404 });
  const target = resolve(CLIENT_DIR, relative);
  if (!target.startsWith(`${CLIENT_DIR}${sep}`)) return new Response("Forbidden", { status: 403 });
  try {
    const file = statSync(target);
    if (!file.isFile()) return new Response("Not found", { status: 404 });
    const headers = {
      "Content-Type": MIME_TYPES.get(extname(target).toLowerCase()) || "application/octet-stream",
      "Content-Length": String(file.size),
      "Cache-Control": relative.startsWith("assets/") ? "public, max-age=31536000, immutable" : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    };
    if (request.method === "HEAD") return new Response(null, { headers });
    return new Response(Readable.toWeb(createReadStream(target)), { headers });
  } catch (error) {
    if (error?.code === "ENOENT") return new Response("Not found", { status: 404 });
    throw error;
  }
}

const d1 = createD1Adapter(sqlite);
const bucket = createR2Adapter();
const runtimeEnv = {
  ...process.env,
  ASSETS: { fetch: fetchStaticAsset },
  DB: d1,
  JOURNAL_ASSETS: bucket,
  IMAGES: {
    input(stream) {
      return {
        transform() {
          return {
            async output() {
              return { response: async () => new Response(stream) };
            },
          };
        },
      };
    },
  },
};

const authAttempts = new Map();

function clientIp(request) {
  return String(request.headers["x-forwarded-for"] || request.socket?.remoteAddress || "unknown").split(",")[0].trim();
}

function allowAuthAttempt(ip) {
  const now = Date.now();
  const current = authAttempts.get(ip);
  if (!current || current.resetAt <= now) {
    authAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  current.count += 1;
  return current.count <= 10;
}

function parseCookies(value = "") {
  return Object.fromEntries(value.split(";").map((part) => {
    const index = part.indexOf("=");
    return index < 0 ? [part.trim(), ""] : [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }).filter(([key]) => key));
}

function tokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

function findSession(cookieHeader) {
  const token = parseCookies(cookieHeader)[SESSION_COOKIE];
  if (!token) return null;
  const user = sqlite.prepare(`
    SELECT users.id, users.email, users.display_name AS name, sessions.expires_at AS expiresAt
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.id_hash = ? AND sessions.expires_at > ?
  `).get(tokenHash(token), Date.now());
  return user ?? null;
}

function requestIsSecure(request) {
  return request.headers["x-forwarded-proto"] === "https" || process.env.PUBLIC_URL?.startsWith("https://");
}

function sessionCookie(token, request, expiresAt) {
  return [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    requestIsSecure(request) ? "Secure" : "",
    `Expires=${new Date(expiresAt).toUTCString()}`,
    `Max-Age=${Math.max(0, Math.floor((expiresAt - Date.now()) / 1000))}`,
  ].filter(Boolean).join("; ");
}

async function passwordHash(password) {
  const salt = randomBytes(16).toString("base64url");
  const derived = await scrypt(password, salt, 64);
  return `scrypt:${salt}:${Buffer.from(derived).toString("base64url")}`;
}

async function passwordMatches(password, encoded) {
  const [algorithm, salt, stored] = String(encoded).split(":");
  if (algorithm !== "scrypt" || !salt || !stored) return false;
  const actual = Buffer.from(await scrypt(password, salt, 64));
  const expected = Buffer.from(stored, "base64url");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function normalizedReturnTo(value) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

function jsonResponse(response, status, payload, headers = {}) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_AUTH_BODY) throw new Error("BODY_TOO_LARGE");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function validOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  const forwardedProto = request.headers["x-forwarded-proto"] || "http";
  const forwardedHost = request.headers["x-forwarded-host"] || request.headers.host;
  try {
    return new URL(origin).origin === `${forwardedProto}://${forwardedHost}`;
  } catch {
    return false;
  }
}

function createSession(userId, request) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  sqlite.prepare("INSERT INTO sessions (id_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .run(tokenHash(token), userId, expiresAt, now);
  return sessionCookie(token, request, expiresAt);
}

async function handleAuthApi(request, response, pathname) {
  if (request.method === "GET" && pathname === "/api/self-host/auth/session") {
    const user = findSession(request.headers.cookie);
    return jsonResponse(response, 200, { user: user ? { id: user.id, email: user.email, name: user.name } : null });
  }
  if (request.method !== "POST" || !validOrigin(request)) {
    return jsonResponse(response, validOrigin(request) ? 405 : 403, { error: validOrigin(request) ? "请求方法无效" : "请求来源无效" });
  }
  if (pathname === "/api/self-host/auth/logout") {
    const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
    if (token) sqlite.prepare("DELETE FROM sessions WHERE id_hash = ?").run(tokenHash(token));
    return jsonResponse(response, 200, { ok: true }, { "Set-Cookie": sessionCookie("", request, 0) });
  }
  if (!allowAuthAttempt(clientIp(request))) {
    return jsonResponse(response, 429, { error: "尝试次数过多，请 15 分钟后再试" });
  }
  let body;
  try {
    body = await readJson(request);
  } catch {
    return jsonResponse(response, 400, { error: "请求格式无效" });
  }
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 10 || password.length > 128) {
    return jsonResponse(response, 400, { error: "请输入有效邮箱和 10–128 位密码" });
  }
  if (pathname === "/api/self-host/auth/register") {
    if (!ALLOW_REGISTRATION) return jsonResponse(response, 403, { error: "管理员已关闭新账号注册" });
    const displayName = String(body.name || email.split("@")[0]).trim().slice(0, 40) || "手帐用户";
    if (sqlite.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
      return jsonResponse(response, 409, { error: "这个邮箱已经注册，请直接登录" });
    }
    const id = randomUUID();
    sqlite.prepare("INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(id, email, displayName, await passwordHash(password), Date.now());
    return jsonResponse(response, 201, { user: { id, email, name: displayName } }, { "Set-Cookie": createSession(id, request) });
  }
  if (pathname === "/api/self-host/auth/login") {
    const user = sqlite.prepare("SELECT id, email, display_name AS name, password_hash AS passwordHash FROM users WHERE email = ?").get(email);
    if (!user || !(await passwordMatches(password, user.passwordHash))) {
      return jsonResponse(response, 401, { error: "邮箱或密码不正确" });
    }
    sqlite.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
    return jsonResponse(response, 200, { user: { id: user.id, email: user.email, name: user.name } }, { "Set-Cookie": createSession(user.id, request) });
  }
  return jsonResponse(response, 404, { error: "接口不存在" });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function loginPage(returnTo) {
  const safeReturnTo = escapeHtml(normalizedReturnTo(returnTo));
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>登录 · 拾页</title><style>
  :root{color-scheme:light;font-family:ui-serif,"Noto Serif SC",serif;background:#e9e0d3;color:#332d28}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:radial-gradient(circle at 15% 15%,#fff9 0 8%,transparent 28%),linear-gradient(145deg,#e7dccb,#f6f1e8 48%,#d8c8b5)}main{width:min(920px,100%);display:grid;grid-template-columns:1fr 1fr;overflow:hidden;border:1px solid #fff8;border-radius:28px;background:#f8f3eacc;box-shadow:0 30px 80px #58442b30;backdrop-filter:blur(18px)}.intro{padding:54px;background:#526153;color:#fbf7ef;position:relative}.intro:after{content:"✦";position:absolute;right:28px;bottom:20px;font-size:80px;color:#ffffff18}.eyebrow{letter-spacing:.28em;font-size:12px;opacity:.72}.intro h1{margin:26px 0 12px;font-size:50px;font-weight:500}.intro p{line-height:1.9;opacity:.8}.forms{padding:44px 42px}nav{display:flex;gap:8px;margin-bottom:28px}nav button{border:0;border-radius:99px;padding:9px 18px;background:transparent;color:#786d62;cursor:pointer}.active{background:#e7ddd0!important;color:#332d28!important}form{display:grid;gap:15px}form[hidden]{display:none}label{display:grid;gap:7px;font-size:13px;color:#6f6257}input{width:100%;padding:13px 14px;border:1px solid #d8ccbe;border-radius:12px;background:#fffdf9;font:inherit;outline:none}input:focus{border-color:#657667;box-shadow:0 0 0 3px #65766716}.submit{margin-top:6px;border:0;border-radius:12px;padding:13px;background:#526153;color:white;font:inherit;cursor:pointer}.submit:disabled{opacity:.55}.message{min-height:22px;margin:18px 0 0;font-size:13px;color:#9a514c}.back{display:block;margin-top:28px;color:#74685e;text-decoration:none;font-size:13px}@media(max-width:720px){main{grid-template-columns:1fr}.intro{padding:32px}.intro h1{font-size:38px}.forms{padding:32px 26px}}
  </style></head><body><main><section class="intro"><span class="eyebrow">SHIYUE JOURNAL</span><h1>拾页</h1><p>把散落的照片和心情，慢慢贴进自己的纸上。登录后，你的手帐会保存在这台私人服务器，并能跨设备继续编辑。</p></section><section class="forms"><nav><button class="active" data-mode="login">登录</button>${ALLOW_REGISTRATION ? '<button data-mode="register">注册</button>' : ""}</nav><form id="login"><label>邮箱<input name="email" type="email" autocomplete="email" required></label><label>密码<input name="password" type="password" autocomplete="current-password" minlength="10" maxlength="128" required></label><button class="submit">登录并继续</button></form>${ALLOW_REGISTRATION ? '<form id="register" hidden><label>昵称<input name="name" autocomplete="name" maxlength="40" placeholder="怎么称呼你"></label><label>邮箱<input name="email" type="email" autocomplete="email" required></label><label>密码<input name="password" type="password" autocomplete="new-password" minlength="10" maxlength="128" placeholder="至少 10 位" required></label><button class="submit">创建账号</button></form>' : ""}<p class="message" role="alert"></p><a class="back" href="${safeReturnTo}">← 暂不登录，返回手帐</a></section></main><script>
  const returnTo=${JSON.stringify(normalizedReturnTo(returnTo))};const message=document.querySelector('.message');document.querySelectorAll('[data-mode]').forEach(button=>button.onclick=()=>{document.querySelectorAll('[data-mode]').forEach(item=>item.classList.toggle('active',item===button));document.querySelectorAll('form').forEach(form=>form.hidden=form.id!==button.dataset.mode);message.textContent=''});document.querySelectorAll('form').forEach(form=>form.onsubmit=async event=>{event.preventDefault();const submit=form.querySelector('.submit');submit.disabled=true;message.textContent='正在处理…';const data=Object.fromEntries(new FormData(form));try{const response=await fetch('/api/self-host/auth/'+form.id,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});const payload=await response.json();if(!response.ok)throw new Error(payload.error||'操作失败');location.href=returnTo}catch(error){message.textContent=error.message}finally{submit.disabled=false}});
  </script></body></html>`;
}

function nodeRequestUrl(request) {
  const proto = request.headers["x-forwarded-proto"] || "http";
  const host = request.headers["x-forwarded-host"] || request.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}${request.url || "/"}`;
}

function toWebRequest(request, url, headers) {
  const hasBody = !["GET", "HEAD"].includes(request.method || "GET");
  return new Request(url, {
    method: request.method,
    headers,
    body: hasBody ? Readable.toWeb(request) : undefined,
    duplex: hasBody ? "half" : undefined,
  });
}

async function sendWebResponse(nodeResponse, webResponse, method) {
  const headers = {};
  webResponse.headers.forEach((value, key) => { headers[key] = value; });
  nodeResponse.writeHead(webResponse.status, headers);
  if (method === "HEAD" || !webResponse.body) return nodeResponse.end();
  await pipeline(Readable.fromWeb(webResponse.body), nodeResponse);
}

const server = createServer(async (request, response) => {
  try {
    const absoluteUrl = nodeRequestUrl(request);
    const url = new URL(absoluteUrl);
    if (url.pathname === "/healthz") return jsonResponse(response, 200, { ok: true, storage: "sqlite+filesystem" });
    if (url.pathname.startsWith("/api/self-host/auth/")) return await handleAuthApi(request, response, url.pathname);
    if (url.pathname === "/signin-with-chatgpt") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return response.end(loginPage(url.searchParams.get("return_to")));
    }
    if (url.pathname === "/signout-with-chatgpt") {
      const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
      if (token) sqlite.prepare("DELETE FROM sessions WHERE id_hash = ?").run(tokenHash(token));
      response.writeHead(302, {
        Location: normalizedReturnTo(url.searchParams.get("return_to")),
        "Set-Cookie": sessionCookie("", request, 0),
        "Cache-Control": "no-store",
      });
      return response.end();
    }

    const headers = new Headers();
    for (const [key, value] of Object.entries(request.headers)) {
      if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
    }
    for (const key of ["oai-authenticated-user-id", "oai-authenticated-user-email", "oai-authenticated-user-full-name", "oai-authenticated-user-full-name-encoding"]) {
      headers.delete(key);
    }
    const user = findSession(request.headers.cookie);
    if (user) {
      headers.set("oai-authenticated-user-id", user.id);
      headers.set("oai-authenticated-user-email", user.email);
      headers.set("oai-authenticated-user-full-name", encodeURIComponent(user.name));
      headers.set("oai-authenticated-user-full-name-encoding", "percent-encoded-utf-8");
    }
    const webRequest = toWebRequest(request, absoluteUrl, headers);
    const webResponse = await worker.fetch(webRequest, runtimeEnv, { waitUntil() {}, passThroughOnException() {} });
    await sendWebResponse(response, webResponse, request.method);
  } catch (error) {
    console.error("request failed", error);
    if (!response.headersSent) jsonResponse(response, 500, { error: "服务器暂时无法处理请求" });
    else response.destroy(error);
  }
});

server.listen(Number.isFinite(PORT) ? PORT : 3000, HOST, () => {
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : PORT;
  console.log(`拾页 Linux 服务已启动：http://${HOST}:${port}`);
  console.log(`数据目录：${DATA_DIR}`);
});

function shutdown(signal) {
  console.log(`收到 ${signal}，正在安全关闭…`);
  server.close(() => {
    sqlite.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
