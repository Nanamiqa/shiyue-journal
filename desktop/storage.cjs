/* eslint-disable @typescript-eslint/no-require-imports */
const { mkdirSync, statSync, statfsSync } = require("node:fs");
const { dirname, join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const { keys, journalKey, assetCodec, backupEntries, validateCollection } = require("./library.cjs");
const MAX_KEY_LENGTH = 320;

function assertStorageKey(key) {
  if (typeof key !== "string" || key.length < 1 || key.length > MAX_KEY_LENGTH || !/^[\w:.-]+$/u.test(key)) {
    throw new Error("Invalid desktop storage key");
  }
}

function fileSize(path) {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
}

function createDesktopStorage(userDataPath) {
  mkdirSync(userDataPath, { recursive: true });
  const databasePath = join(userDataPath, "library.sqlite");
  mkdirSync(dirname(databasePath), { recursive: true });
  const database = new DatabaseSync(databasePath);
  database.exec("PRAGMA journal_mode = WAL");
  database.exec("PRAGMA synchronous = FULL");
  database.exec("PRAGMA foreign_keys = ON");
  database.exec("PRAGMA busy_timeout = 5000");
  database.exec(`
    CREATE TABLE IF NOT EXISTS app_kv (
      key TEXT PRIMARY KEY NOT NULL,
      value_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS schema_meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
    INSERT INTO schema_meta (key, value) VALUES ('schema_version', '1')
    ON CONFLICT(key) DO NOTHING;
  `);

  const readStatement = database.prepare("SELECT value_json AS valueJson FROM app_kv WHERE key = ?");
  const writeStatement = database.prepare(`
    INSERT INTO app_kv (key, value_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value_json = excluded.value_json,
      updated_at = excluded.updated_at
  `);
  const codec = assetCodec(join(userDataPath, "assets"));
  database.exec(`
    CREATE TABLE IF NOT EXISTS recycle (
      id INTEGER PRIMARY KEY, kind TEXT NOT NULL, label TEXT NOT NULL, removed INTEGER NOT NULL,
      payload TEXT NOT NULL
    );
  `);
  const saveTrash = database.prepare("INSERT INTO recycle(kind,label,removed,payload) VALUES (?,?,?,?)");
  const getTrash = database.prepare("SELECT * FROM recycle WHERE id=?");
  function get(key) {
    assertStorageKey(key);
    const row = readStatement.get(key);
    return row ? codec.decode(row.valueJson) : null;
  }
  function commit(entries, options = {}) {
    database.exec("BEGIN IMMEDIATE");
    try {
      if (options.restore) {
        const old = keys.map(key => readStatement.get(key)?.valueJson ?? readStatement.get(key.replace(/:guest$/, ""))?.valueJson);
        if (old[0]) saveTrash.run("library", "恢复前的手帐库", Date.now(), JSON.stringify(old));
      }
      for (const [key, value] of entries) {
        assertStorageKey(key);
        const journal = keys.includes(key);
        if (journal) validateCollection(key, value);
        const json = journal ? codec.encode(value) : JSON.stringify(value);
        if (journal && !options.restore && key !== keys[2]) {
          const before = JSON.parse(readStatement.get(key)?.valueJson ?? "null");
          const books = key === keys[0];
          const ids = new Set((books ? value.books ?? [] : value).map(x => x.id));
          for (const item of (books ? before?.books : before) ?? []) {
            if (!ids.has(item.id)) saveTrash.run(books ? "book" : "material", item.title || item.name || "未命名", Date.now(), JSON.stringify(item));
          }
        }
        writeStatement.run(key, json, Date.now());
      }
      if (options.restoredId) database.prepare("DELETE FROM recycle WHERE id=?").run(options.restoredId);
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }
  return {
    get, commit,
    set(key, value) { commit([[key, value]]); },
    readJournal(key) {
      const result = get(journalKey(key));
      if (result !== null) validateCollection(keys.includes(key) ? key : key + ":guest", result);
      return result;
    },
    writeJournal(key, value) { commit([[journalKey(key, true), value]]); },
    restore(value) { commit(backupEntries(value), { restore: true }); },
    listTrash() {
      return database.prepare("SELECT id,kind,label,removed FROM recycle ORDER BY id DESC").all();
    },
    recover(id) {
      const row = getTrash.get(id);
      if (!row) throw new Error("Missing deleted item");
      if (row.kind === "library") {
        const old = JSON.parse(row.payload);
        commit(keys.map((key,i) => [key, codec.decode(old[i] ?? "[]")]), { restore: true, restoredId: id });
      } else {
        const key = row.kind === "book" ? keys[0] : keys[1];
        const data = get(key);
        const list = key === keys[0] ? data.books : data;
        const item = codec.decode(row.payload);
        if (list.some(other => other.id === item.id)) throw new Error("Duplicate item");
        list.push(item);
        commit([[key, data]], { restoredId: id });
      }
    },
    stats() {
      const assetBytes = require("node:fs").readdirSync(join(userDataPath, "assets")).reduce((sum, name) => sum + fileSize(join(userDataPath,"assets",name)), 0);
      const usage = assetBytes + fileSize(databasePath) + fileSize(`${databasePath}-wal`) + fileSize(`${databasePath}-shm`);
      let quota = Math.max(usage, 1);
      try {
        const disk = statfsSync(userDataPath);
        quota = usage + Number(disk.bavail) * Number(disk.bsize);
      } catch {
        quota = Math.max(usage * 4, 1024 * 1024 * 1024);
      }
      return { usage, quota, databasePath };
    },
    close() {
      database.exec("PRAGMA wal_checkpoint(TRUNCATE)");
      database.close();
    },
  };
}

module.exports = { createDesktopStorage };
