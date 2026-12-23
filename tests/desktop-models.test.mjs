import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const { createModelManager, normalizeSettings } = require("../desktop/models.cjs");

function createHarness(fetchImpl) {
  const values = new Map();
  const storage = {
    get(key) { return values.has(key) ? values.get(key) : null; },
    set(key, value) { values.set(key, structuredClone(value)); },
  };
  const safeStorage = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (value) => Buffer.from(`encrypted:${value}`, "utf8"),
    decryptStringAsync: async (value) => ({ result: value.toString("utf8").replace(/^encrypted:/, ""), shouldReEncrypt: false }),
  };
  return { values, manager: createModelManager({ storage, safeStorage, fetchImpl }) };
}

test("desktop model settings reject insecure remote endpoints", () => {
  assert.throws(() => normalizeSettings({
    vision: { endpoint: "http://example.com/v1", model: "vision" },
    planner: { endpoint: "https://example.com/v1", model: "planner" },
  }), /HTTPS/);
  assert.equal(normalizeSettings({
    vision: { endpoint: "http://127.0.0.1:11434/v1/chat/completions", model: "local" },
  }).vision.model, "local");
});

test("desktop model keys are encrypted and never returned to the renderer", async () => {
  const { manager, values } = createHarness(async () => new Response());
  const settings = await manager.saveSettings({
    vision: { endpoint: "https://vision.example/v1/chat/completions", model: "vision-model", apiKey: "vision-secret" },
    planner: { endpoint: "https://planner.example/v1/chat/completions", model: "planner-model", apiKey: "planner-secret" },
  });
  assert.equal(settings.vision.hasKey, true);
  assert.equal(settings.planner.hasKey, true);
  assert.equal("apiKey" in settings.vision, false);
  const stored = JSON.stringify([...values.entries()]);
  assert.doesNotMatch(stored, /vision-secret|planner-secret/);
  await assert.rejects(manager.saveSettings({
    ...settings, vision:{...settings.vision, endpoint:"https://other.example/v1"},
  }), /重新输入/);
  assert.equal(JSON.stringify([...values.entries()]),stored);
});

test("desktop model service calls vision and planner with structured results", async () => {
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    const isVision = Array.isArray(body.messages?.[0]?.content);
    const content = isVision
      ? JSON.stringify({ photos: [{ id: "photo-1", summary: "白色桌面", scene: "室内", activity: "", subjects: ["杯子"], details: ["窗边光线"], moodTags: ["安静"], visibleText: [], peopleCount: 0, timeOfDay: "day", cropFocus: { x: 0.5, y: 0.5, confidence: 0.8 }, stickerSubjects: [], confidence: 0.9 }] })
      : JSON.stringify({ version: 1, title: "日常", photos: ["a","b","c"].map(id => ({id, caption:"窗边"})) });
    return Response.json({ choices: [{ message: { content } }], usage: { total_tokens: 12 } });
  };
  const { manager } = createHarness(fetchImpl);
  await manager.saveSettings({
    vision: { endpoint: "https://vision.example/v1/chat/completions", model: "vision-model", apiKey: "vision-key" },
    planner: { endpoint: "https://planner.example/v1/chat/completions", model: "planner-model", apiKey: "planner-key" },
  });
  const imageDataUrl = "data:image/png;base64,iVBORw0KGgo=";
  const vision = await manager.vision({ photos: [{ id: "photo-1", imageDataUrl }] });
  assert.equal(vision.ok, true);
  assert.equal(vision.analyses[0].id, "photo-1");
  const plan = await manager.plan({ photos: ["a","b","c"].map(id => ({id})) });
  assert.equal(plan.ok, true);
  assert.equal(plan.plan.title, "日常");
  const incomplete = await manager.plan({photos:["a","b","d"].map(id=>({id})),generateCopy:true});
  assert.equal(incomplete.code,"INVALID_RESPONSE");
});

test("desktop model service classifies invalid keys", async () => {
  const { manager } = createHarness(async () => new Response("unauthorized", { status: 401 }));
  await manager.saveSettings({
    vision: { endpoint: "https://vision.example/v1/chat/completions", model: "vision-model", apiKey: "bad-key" },
    planner: { endpoint: "https://planner.example/v1/chat/completions", model: "planner-model", apiKey: "bad-key" },
  });
  const result = await manager.vision({ photos: [{ id: "photo-1", imageDataUrl: "data:image/png;base64,iVBORw0KGgo=" }] });
  assert.equal(result.ok, false);
  assert.equal(result.code, "INVALID_KEY");
});
