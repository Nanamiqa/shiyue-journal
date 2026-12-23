/* eslint-disable @typescript-eslint/no-require-imports */
const { createHash, randomUUID } = require("node:crypto");
const { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const keys = ["workspaces:main", "materials:all", "fonts:all"].map(name => "indexed-store:" + name + ":guest");
function journalKey(key, writing = false) {
  if (typeof key !== "string" || !(keys.includes(key) || (!writing && keys.includes(key + ":guest")))) {
    throw new Error("Unknown journal collection");
  }
  return key;
}
const hash = data => createHash("sha256").update(data).digest("hex");
function atomicWrite(path, data) {
  const tmp = path + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(tmp, data, { flag: "wx", flush: true });
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}

// Database references are private to the storage layer. Portable backups use data URLs.
function assetCodec(directory) {
  mkdirSync(directory, { recursive: true });
  function encode(value) {
    const seen = new Map();
    return JSON.stringify(value, (key, item) => {
      if (item && typeof item === "object" && Object.hasOwn(item, "$shiyueBlob")) throw new Error("Invalid external reference");
      if (!["dataUrl","src","source"].includes(key) || typeof item !== "string" || !item.startsWith("data:")) return item;
      if (seen.has(item)) return seen.get(item);
      const match = /^data:[^,]{0,200};base64,/i.exec(item);
      if (!match) return item;
      const bytes = Buffer.from(item.slice(match[0].length), "base64");
      const digest = hash(bytes);
      const target = join(directory, digest);
      if (!existsSync(target) || hash(readFileSync(target)) !== digest) atomicWrite(target, bytes);
      const ref = { $shiyueBlob: digest, header: match[0] };
      seen.set(item, ref);
      return ref;
    });
  }
  function decode(json) {
    const seen = new Map();
    return JSON.parse(json, (_key, item) => {
      if (!item || typeof item !== "object" || !Object.hasOwn(item, "$shiyueBlob")) return item;
      const digest = item.$shiyueBlob;
      if (typeof digest !== "string" || !/^[a-f0-9]{64}$/.test(digest)) throw new Error("Invalid asset reference");
      if (!seen.has(digest)) {
        const bytes = readFileSync(join(directory, digest));
        if (hash(bytes) !== digest) throw new Error("Asset integrity check failed");
        seen.set(digest, bytes.toString("base64"));
      }
      return item.header + seen.get(digest);
    });
  }
  return { encode, decode };
}

function validateCollection(key, data) {
  function check(list) {
    if (!Array.isArray(list) || list.some(x => !x || typeof x.id !== "string" || !x.id) ||
        new Set(list.map(x => x.id)).size !== list.length) throw new Error("Invalid journal items");
  }
  if (key === keys[0]) {
    const books = data?.books ?? [{ id: "legacy", pages: data?.pages }];
    check(books);
    if (!books.length) throw new Error("Empty library");
    for (const book of books) {
      check(book.pages);
      if (!book.pages.length) throw new Error("Empty book");
      for (const page of book.pages) {
        if (typeof page.title !== "string" || typeof page.date !== "string") throw new Error("Invalid page");
        if (page.versions !== undefined) check(page.versions);
        for (const record of [page, ...(page.versions ?? [])]) {
          if (record.canvas !== undefined && !Array.isArray(record.canvas?.objects)) throw new Error("Invalid canvas");
          if (record !== page && !record.canvas) throw new Error("Missing page version");
        }
      }
    }
  } else {
    check(data);
    for (const item of data) {
      if (typeof item.dataUrl !== "string" || !/^data:[^,]*;base64,.+/i.test(item.dataUrl) ||
          typeof (key === keys[1] ? item.name : item.family) !== "string") throw new Error("Invalid asset");
    }
  }
}

function backupEntries(value) {
  if (value?.format !== "shiyue-journal" || ![1,2].includes(value.version)) throw new Error("Unknown backup");
  const entries = keys.map((key, i) => [key, [value.workspace,value.materials,value.fonts][i]]);
  for (const [key, data] of entries) validateCollection(key, data);
  return entries;
}
function serializeBackup(value) {
  backupEntries(value);
  const { format, version, exportedAt, workspace, materials, fonts } = value;
  const body = { format, version, exportedAt, workspace, materials, fonts };
  const json = JSON.stringify({ ...body, checksum: hash(JSON.stringify(body)) });
  if (Buffer.byteLength(json) > 510 * 1024 * 1024) throw new Error("Backup too large");
  return json;
}
function parseBackup(json) {
  const { checksum, ...body } = JSON.parse(json);
  if (checksum !== undefined && hash(JSON.stringify(body)) !== checksum) throw new Error("Backup checksum mismatch");
  backupEntries(body);
  return body;
}
module.exports = { keys, journalKey, assetCodec, validateCollection, backupEntries, serializeBackup, parseBackup, atomicWrite };
