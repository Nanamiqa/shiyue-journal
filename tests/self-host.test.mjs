import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import test from "node:test";

const projectRoot = new URL("../", import.meta.url);
const [nodeMajor, nodeMinor] = process.versions.node.split(".").map(Number);
const sqliteArgs = nodeMajor === 22 && nodeMinor < 13 ? ["--experimental-sqlite"] : [];

function startServer(dataDir) {
  const child = spawn(process.execPath, [...sqliteArgs, "self-host/server.mjs"], {
    cwd: projectRoot,
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: "0",
      DATA_DIR: dataDir,
      ALLOW_REGISTRATION: "true",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`服务启动超时\n${output}`)), 15_000);
    const inspect = (chunk) => {
      output += chunk.toString();
      const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve({ baseUrl: `http://127.0.0.1:${match[1]}`, child });
      }
    };
    child.stdout.on("data", inspect);
    child.stderr.on("data", (chunk) => { output += chunk.toString(); });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`服务启动前退出，状态 ${code}\n${output}`));
    });
  });
  return ready;
}

function stopServer(child) {
  if (child.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5_000);
    child.once("exit", () => {
      clearTimeout(timeout);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

test("Linux self-host keeps accounts and journal backups across restarts", { timeout: 45_000 }, async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "shiyue-self-host-"));
  let running;
  try {
    running = await startServer(dataDir);

    const health = await fetch(`${running.baseUrl}/healthz`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true, storage: "sqlite+filesystem" });

    const home = await fetch(`${running.baseUrl}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /登录同步/);

    const signIn = await fetch(`${running.baseUrl}/signin-with-chatgpt?return_to=/`);
    assert.equal(signIn.status, 200);
    assert.match(await signIn.text(), /你的手帐会保存在这台私人服务器/);

    const forgedIdentity = await fetch(`${running.baseUrl}/api/cloud-backup?metadata=1`, {
      headers: {
        "oai-authenticated-user-id": "forged-user",
        "oai-authenticated-user-email": "forged@example.com",
      },
    });
    assert.equal(forgedIdentity.status, 401);

    const registration = await fetch(`${running.baseUrl}/api/self-host/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "测试用户", email: "self-host@example.com", password: "strong-test-password" }),
    });
    assert.equal(registration.status, 201);
    const cookie = registration.headers.get("set-cookie")?.split(";", 1)[0];
    assert.match(cookie ?? "", /^shiyue_session=/);

    const session = await fetch(`${running.baseUrl}/api/self-host/auth/session`, { headers: { cookie } });
    assert.equal(session.status, 200);
    assert.equal((await session.json()).user.email, "self-host@example.com");

    const backupBody = JSON.stringify({ version: 2, journals: [{ id: "persistent" }] });
    const backupHeaders = {
      cookie,
      "content-type": "application/json",
      "x-journal-format": "shiyue-journal/2",
      "x-journal-size": String(Buffer.byteLength(backupBody)),
      "x-journal-base-revision": "0",
    };
    const upload = await fetch(`${running.baseUrl}/api/cloud-backup`, { method: "PUT", headers: backupHeaders, body: backupBody });
    assert.equal(upload.status, 200);
    assert.equal((await upload.json()).backup.revision, 1);

    const staleUpload = await fetch(`${running.baseUrl}/api/cloud-backup`, { method: "PUT", headers: backupHeaders, body: backupBody });
    assert.equal(staleUpload.status, 409);

    const secondRegistration = await fetch(`${running.baseUrl}/api/self-host/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "隔离用户", email: "isolated@example.com", password: "another-strong-password" }),
    });
    assert.equal(secondRegistration.status, 201);
    const secondCookie = secondRegistration.headers.get("set-cookie")?.split(";", 1)[0];
    const isolatedBackup = await fetch(`${running.baseUrl}/api/cloud-backup?metadata=1`, { headers: { cookie: secondCookie } });
    assert.deepEqual(await isolatedBackup.json(), { backup: null });

    await stopServer(running.child);
    running = await startServer(dataDir);

    const restoredSession = await fetch(`${running.baseUrl}/api/self-host/auth/session`, { headers: { cookie } });
    assert.equal((await restoredSession.json()).user.email, "self-host@example.com");
    const restoredBackup = await fetch(`${running.baseUrl}/api/cloud-backup`, { headers: { cookie } });
    assert.equal(restoredBackup.status, 200);
    assert.deepEqual(await restoredBackup.json(), JSON.parse(backupBody));
  } finally {
    if (running) await stopServer(running.child);
    await rm(dataDir, { recursive: true, force: true });
  }
});
