import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("renders the Shiyue journal studio", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>拾页 · 把日子贴进纸里<\/title>/i);
  assert.match(html, /把日子贴进纸里/);
  assert.match(html, /原图/);
  assert.match(html, /实拍感/);
  assert.match(html, /一键成页/);
  assert.match(html, /导入照片或贴纸/);
  assert.match(html, /撤销/);
  assert.match(html, /存为 PDF/);
  assert.match(html, /模板/);
  assert.match(html, /我的手帐库/);
  assert.match(html, /当前手帐/);
  assert.match(html, /备份全部/);
  assert.match(html, /<small>版本<\/small>/);
  assert.match(html, /画布缩放/);
  assert.match(html, /<small>图层<\/small>/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Your site is taking shape/i);
});

test("bundles the realistic journal templates and material atlases", async () => {
  const source = await readFile(new URL("../app/JournalStudio.tsx", import.meta.url), "utf8");
  assert.match(source, /糖果拼贴/);
  assert.match(source, /留白日签/);
  assert.match(source, /exportPage\("original"\)/);
  assert.match(source, /exportPage\("realistic"\)/);
  assert.match(source, /renderCameraCapture/);
  assert.match(source, /多图一键生成真人手帐/);
  assert.match(source, /buildAutoJournalPage/);
  assert.doesNotMatch(source, /AUTO_JOURNAL_LAYOUTS/);
  assert.match(source, /analyzeJournalPhotos/);
  assert.match(source, /layoutJournal\(next,profiles,measure\)/);
  assert.match(source, /convertAutoJournalSticker/);
  assert.match(source, /智能生成真人手帐|多图一键生成真人手帐/);
  assert.match(source, /生成 3 个版式方案/);
  assert.match(source, /一键成页前/);
  assert.match(source, /storage\.estimate/);
  assert.match(source, /loadVerifiedPage\(canvas,candidate\.sheets\[0\]\.canvas\)/);
  assert.match(source, /sheet\.preview/);
  assert.match(source, /spreadHistoryRef/);
  assert.match(source, /originX: "center"/);
  assert.match(source, /left: frame\.left \+ frame\.width \/ 2/);
  assert.match(source, /journalAnchor/);
  assert.match(source, /requestPhotoVision/);
  assert.match(source, /mergeVisionAnalysis/);
  assert.match(source, /layout\.captions/);
  assert.match(source, /captionPlacement/);
  assert.match(source, /context\.measureText/);
  assert.match(source, /理解照片内容（Qwen）/);
  assert.match(source, /生活小物贴纸/);
  assert.match(source, /材质贴纸/);
  assert.match(source, /和纸 · PET · 合成纸/);
  assert.match(source, /彩波野餐/);
  assert.match(source, /猫咪夏日/);
  assert.match(source, /templateLifestyleSticker/);
  assert.match(source, /templateCraftMaterial/);
  assert.match(source, /rice-washi/);
  assert.match(source, /sage-pulp/);
  assert.match(source, /coral-dot/);
  assert.match(source, /rainbow-frame-pet/);

  const planner = await readFile(new URL("../app/api/journal-plan/route.ts", import.meta.url), "utf8");
  assert.match(planner, /DEEPSEEK_API_KEY/);
  assert.match(planner, /response_format/);
  assert.match(planner, /json_object/);
  assert.match(planner, /captionPlacement/);
  assert.match(planner, /每张照片的 caption 必须只结合该照片自己的/);

  const vision = await readFile(new URL("../app/api/photo-vision/route.ts", import.meta.url), "utf8");
  assert.match(vision, /DASHSCOPE_API_KEY/);
  assert.match(vision, /qwen3-vl-flash/);
  assert.match(vision, /image_url/);
  assert.match(vision, /json_object/);

  const photoSheet = await stat(new URL("../public/journal-life-contact-sheet.png", import.meta.url));
  const materialAtlas = await stat(new URL("../public/journal-material-atlas.png", import.meta.url));
  const stickerAtlas = await stat(new URL("../public/shiyue-sticker-atlas-v1.png", import.meta.url));
  const craftAtlas = await stat(new URL("../public/shiyue-material-atlas-v2.png", import.meta.url));
  assert.ok(photoSheet.size > 100_000);
  assert.ok(materialAtlas.size > 100_000);
  assert.ok(stickerAtlas.size > 400_000);
  assert.ok(craftAtlas.size > 400_000);
});

test("protects each user's cloud journal backup behind sign-in", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("cloud-auth-test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  const response = await worker.fetch(
    new Request("http://localhost/api/cloud-backup?metadata=1"),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "请先登录账号再使用云端同步" });
});

test("keeps the Qwen vision key on the server and validates compressed photos", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("vision-test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  const photos = ["one", "two", "three"].map((id) => ({
    id,
    imageDataUrl: "data:image/jpeg;base64,/9j/2Q==",
  }));
  const response = await worker.fetch(
    new Request("http://localhost/api/photo-vision", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ photos }),
    }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: "VISION_NOT_CONFIGURED" });

  const invalidResponse = await worker.fetch(
    new Request("http://localhost/api/photo-vision", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ photos: photos.slice(0, 2) }),
    }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
  assert.equal(invalidResponse.status, 400);
  assert.deepEqual(await invalidResponse.json(), { error: "待识别照片无效" });
});

test("keeps the smart planner key on the server and falls back when it is absent", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("planner-test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  const photos = ["one", "two", "three"].map((id) => ({
    id,
    name: `${id}.jpg`,
    width: 1200,
    height: 900,
    aspect: 1,
    orientation: "square",
    brightness: 0.55,
    saturation: 0.4,
    contrast: 0.2,
    warmth: 0.05,
    palette: ["#aa8866", "#eeddcc"],
    cutoutScore: 0.6,
    focus: { x: 0.5, y: 0.5, confidence: 0.7 },
    subjectArea: 0.4,
    edgeTouches: 1,
  }));
  const response = await worker.fetch(
    new Request("http://localhost/api/journal-plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        mood: "cream",
        date: "今天",
        context: "",
        titleHint: "今天的小事",
        generateCopy: true,
        allowSticker: true,
        photos,
      }),
    }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: "AI_NOT_CONFIGURED" });
});

test("rejects incomplete photo profiles before calling the planner", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("planner-validation-test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  const response = await worker.fetch(
    new Request("http://localhost/api/journal-plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        mood: "cream",
        date: "今天",
        context: "",
        titleHint: "今天的小事",
        generateCopy: true,
        allowSticker: true,
        photos: ["one", "two", "three"].map((id) => ({ id, aspect: 1, cutoutScore: 0.6, focus: { x: 0.5, y: 0.5 } })),
      }),
    }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "照片档案或生成参数无效" });
});
