/* eslint-disable @typescript-eslint/no-require-imports */
const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { spawnSync } = require("node:child_process");

const executable = join(process.cwd(), "release", "win-unpacked", "拾页.exe");
if (!existsSync(executable)) throw new Error(`Packaged executable not found: ${executable}`);

const result = spawnSync(executable, [], {
  cwd: process.cwd(),
  env: { ...process.env, SHIYUE_DESKTOP_SMOKE: "1", SHIYUE_SMOKE_TEST_CUTOUT: "1" },
  encoding: "utf8",
  stdio: "inherit",
  timeout: 240_000,
});

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
