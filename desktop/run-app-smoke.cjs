/* eslint-disable @typescript-eslint/no-require-imports */
const { spawnSync } = require("node:child_process");
const electronPath = require("electron");

const result = spawnSync(electronPath, ["."], {
  cwd: process.cwd(),
  env: { ...process.env, SHIYUE_DESKTOP_SMOKE: "1" },
  encoding: "utf8",
  stdio: "inherit",
  timeout: 90_000,
});

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
