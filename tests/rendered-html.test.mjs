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
  assert.match(source, /compileJournalFrames/);
  assert.match(source, /convertAutoJournalSticker/);
  assert.match(source, /智能生成真人手帐/);

  const planner = await readFile(new URL("../app/api/journal-plan/route.ts", import.meta.url), "utf8");
  assert.match(planner, /DEEPSEEK_API_KEY/);
  assert.match(planner, /response_format/);
  assert.match(planner, /json_object/);

  const photoSheet = await stat(new URL("../public/journal-life-contact-sheet.png", import.meta.url));
  const materialAtlas = await stat(new URL("../public/journal-material-atlas.png", import.meta.url));
  assert.ok(photoSheet.size > 100_000);
  assert.ok(materialAtlas.size > 100_000);
});

test("keeps the smart planner key on the server and falls back when it is absent", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("planner-test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  const photos = ["one", "two", "three"].map((id) => ({
    id,
    aspect: 1,
    cutoutScore: 0.6,
    focus: { x: 0.5, y: 0.5 },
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
