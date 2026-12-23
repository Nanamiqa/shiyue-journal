import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { serializeBackup, parseBackup } = require("../desktop/library.cjs");
const sample = {
  format:"shiyue-journal",version:2,workspace:{books:[{id:"b",title:"旅行",pages:[{
    id:"p",title:"一",date:"今天",canvas:{objects:[{src:"data:image/png;base64,YWJj"}]}
  }]}]},materials:[{id:"m",name:"cat",dataUrl:"data:image/png;base64,YWJj"}],fonts:[]
};

test("backup rejects changed content and accepts legacy JSON", () => {
  assert.deepEqual(parseBackup(serializeBackup(sample)),sample);
  assert.throws(()=>parseBackup(serializeBackup(sample).replace("旅行","其他")));
  assert.deepEqual(parseBackup(JSON.stringify(sample)),sample);
});

test("legacy database upgrades and committed changes survive abrupt process exit",()=>{
  const dir = mkdtempSync(join(tmpdir(),"shiyue-upgrade-"));
  const run = code => spawnSync(process.execPath,[...(process.versions.node.startsWith("22.") ? ["--experimental-sqlite"] : []),"-e",`
    const {createDesktopStorage}=require("./desktop/storage.cjs");
    const {keys}=require("./desktop/library.cjs");
    const dir=process.argv[1],sample=JSON.parse(process.argv[2]);
    const assert=require("node:assert/strict");
    ${code}
  `,dir,JSON.stringify(sample)],{encoding:"utf8"});
  try {
    const original=run(`
      const db=new (require("node:sqlite").DatabaseSync)(require("node:path").join(dir,"library.sqlite"));
      db.exec("CREATE TABLE app_kv(key TEXT PRIMARY KEY NOT NULL,value_json TEXT NOT NULL,updated_at INTEGER NOT NULL)");
      db.prepare("INSERT INTO app_kv VALUES(?,?,?)").run(keys[0],JSON.stringify(sample.workspace),Date.now());
      db.close();
      const upgraded=createDesktopStorage(dir);
      assert.deepEqual(upgraded.readJournal(keys[0]),sample.workspace);
      sample.workspace.books[0].pages[0].title="saved";
      upgraded.writeJournal(keys[0],sample.workspace);
      process.exit(17);
    `);
    assert.equal(original.status,17,original.stderr);
    const reopened=run(`
      const db=createDesktopStorage(dir);
      sample.workspace.books[0].pages[0].title="saved";
      assert.deepEqual(db.readJournal(keys[0]),sample.workspace);
      db.close();
    `);
    assert.equal(reopened.status,0,reopened.stderr);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("desktop storage isolation, atomic restore, deduplication, recycle and damage detection", () => {
  const dir = mkdtempSync(join(tmpdir(),"shiyue-测试 space-"));
  try {
    const child = spawnSync(process.execPath,[...(process.versions.node.startsWith("22.") ? ["--experimental-sqlite"] : []),"-e",`
      const assert = require("node:assert/strict");
      const {createDesktopStorage} = require("./desktop/storage.cjs");
      const {keys} = require("./desktop/library.cjs");
      const {join} = require("node:path");
      const {readdirSync,writeFileSync} = require("node:fs");
      const dir=process.argv[1], sample = JSON.parse(process.argv[2]);
      let db=createDesktopStorage(dir);
      db.set("credentials:model-vision","encrypted");
      assert.throws(()=>db.readJournal("credentials:model-vision"));
      assert.throws(()=>db.writeJournal("settings:model-config",{}));
      db.restore(sample);
      const extraBook = {...sample.workspace.books[0],id:"b2"};
      db.writeJournal(keys[0],{books:[...sample.workspace.books,extraBook]});
      db.writeJournal(keys[0],sample.workspace);
      const bookId = db.listTrash()[0].id;
      db.recover(bookId);
      assert.deepEqual(db.get(keys[0]).books[1],extraBook);
      db.restore(sample);
      db.close();
      db=createDesktopStorage(dir);
      const files = readdirSync(join(dir,"assets"));
      assert.equal(files.length,1);
      assert.deepEqual(db.readJournal(keys[0]),sample.workspace);
      const bad = structuredClone(sample);
      bad.workspace.books[0].title="invalid";
      bad.fonts=[{family:"font",id:"f",dataUrl:"data:font/ttf;base64,YWJj", $shiyueBlob:"x"}];
      assert.throws(()=>db.restore(bad));
      assert.deepEqual(db.readJournal(keys[0]),sample.workspace);
      assert.equal(db.listTrash().length,1);
      db.writeJournal(keys[1],[]);
      db.recover(db.listTrash()[0].id);
      assert.deepEqual(db.get(keys[1]),sample.materials);
      db.restore({...sample,materials:[]});
      db.recover(db.listTrash()[0].id);
      assert.deepEqual(db.get(keys[1]),sample.materials);
      assert.equal(db.get("credentials:model-vision"),"encrypted");
      writeFileSync(join(dir,"assets",files[0]),"broken");
      assert.throws(()=>db.readJournal(keys[0]));
      db.restore(sample);
      assert.deepEqual(db.readJournal(keys[0]),sample.workspace);
      db.close();
    `,dir,JSON.stringify(sample)],{encoding:"utf8"});
    assert.equal(child.status,0,child.stderr);
    assert.equal(readdirSync(join(dir,"assets")).length,1);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
