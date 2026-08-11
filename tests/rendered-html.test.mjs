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
  assert.match(html, /导出图片/);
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
  assert.match(source, /拟真相机导出/);
  assert.match(source, /renderCameraCapture/);

  const photoSheet = await stat(new URL("../public/journal-life-contact-sheet.png", import.meta.url));
  const materialAtlas = await stat(new URL("../public/journal-material-atlas.png", import.meta.url));
  assert.ok(photoSheet.size > 100_000);
  assert.ok(materialAtlas.size > 100_000);
});
