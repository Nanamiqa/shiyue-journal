/* eslint-disable @typescript-eslint/no-require-imports */
const { spawnSync } = require("node:child_process");
const electronPath = require("electron");

const result = spawnSync(electronPath, [require.resolve("./smoke.cjs")], {
  cwd: process.cwd(),
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  encoding: "utf8",
  stdio: "inherit",
  timeout: 60_000,
});

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
