/* eslint-disable @typescript-eslint/no-require-imports */
const { mkdirSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createDesktopStorage } = require("./storage.cjs");

try {
  const smokePath = join(tmpdir(), `shiyue-desktop-smoke-${process.pid}`);
  mkdirSync(smokePath, { recursive: true });
  let storage = createDesktopStorage(smokePath);
  const payload = { format: "shiyue-smoke", books: [{ id: "local-book" }] };
  storage.set("indexed-store:workspace:smoke", payload);
  storage.close();
  storage = createDesktopStorage(smokePath);
  const restored = storage.get("indexed-store:workspace:smoke");
  if (JSON.stringify(restored) !== JSON.stringify(payload)) {
    throw new Error("Desktop SQLite persistence smoke test failed");
  }
  const stats = storage.stats();
  if (stats.usage <= 0) throw new Error("Desktop SQLite file was not written");
  storage.close();
  rmSync(smokePath, { recursive: true, force: true });
  console.log("Desktop SQLite smoke test passed");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
