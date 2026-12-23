/* eslint-disable @typescript-eslint/no-require-imports */
const { existsSync, mkdtempSync, rmSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { tmpdir } = require("node:os");
const { spawnSync } = require("node:child_process");

const executable = join(process.env.LOCALAPPDATA || "", "Programs", "shiyue-journal", "拾页.exe");
if (!existsSync(executable)) throw new Error(`Installed executable not found: ${executable}`);

const smokeData = mkdtempSync(join(tmpdir(), "shiyue-installed-smoke-"));
function run(expectPersisted, testCutout) {
  const result = spawnSync(executable, [], {
    env: {
      ...process.env,
      SHIYUE_DESKTOP_SMOKE: "1",
      SHIYUE_SMOKE_USER_DATA: smokeData,
      SHIYUE_SMOKE_EXPECT_PERSISTED: expectPersisted ? "1" : "0",
      SHIYUE_SMOKE_TEST_CUTOUT: testCutout ? "1" : "0",
    },
    encoding: "utf8",
    stdio: "inherit",
    timeout: testCutout ? 240_000 : 90_000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Installed app smoke exited with code ${result.status}`);
}

try {
  run(false, true);
  run(true, false);
  console.log("Installed app persistence smoke passed");
} finally {
  const resolvedSmokeData = resolve(smokeData);
  const resolvedTemp = resolve(tmpdir());
  if (!resolvedSmokeData.startsWith(`${resolvedTemp}\\`) || !resolvedSmokeData.includes("shiyue-installed-smoke-")) {
    throw new Error(`Refusing to clean unexpected smoke directory: ${resolvedSmokeData}`);
  }
  rmSync(resolvedSmokeData, { recursive: true, force: true });
}
