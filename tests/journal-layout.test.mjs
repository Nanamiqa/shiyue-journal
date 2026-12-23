import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const js = ts.transpile(readFileSync("app/journalLayout.ts","utf8"),{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022});
const {layoutJournal} = await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const measure = (_,size)=>size;
function box(item,pad=0) {
  const sin=Math.abs(Math.sin(item.angle*Math.PI/180));
  const dx=pad+sin*item.height/2,dy=pad+sin*item.width/2;
  return [item.left-dx,item.top-dy,item.left+item.width+dx,item.top+item.height+dy];
}
test("480 mixed layouts preserve every photo, caption and note, without overlap",()=>{
  const pages=new Set();
  for(const layoutStyle of ["story","airy","asymmetric","collage"]) for(let n=3;n<=6;n++) for(let t=0;t<30;t++){
    const profiles=Array.from({length:n},(_,i)=>({id:"p"+i,aspect:[.56,.75,1,1.33,1.78][(i+t)%5],semantic:i%2 ? {peopleCount:1}:undefined}));
    const plan={layoutStyle,notes:["想".repeat(t%2 ? 72:12),"晴".repeat(t%2 ? 60:0)],photos:profiles.map(({id},i)=>({
      id,role:i===0?"hero":i===3?"sticker":"support",region:i%2?"top-left":"bottom-right",
      caption:"花".repeat(t%3===0 ? 0 : t%3===1 ? 72 : 16+i*4),captionPlacement:["auto","left","right","above","below"][t%5]
    }))};
    const sheets=layoutJournal(plan,profiles,measure);
    pages.add(sheets.length);
    assert.deepEqual(sheets.flatMap(p=>p.frames.map(f=>f.id)),profiles.map(p=>p.id));
    assert.equal(sheets.flatMap(s=>s.notes).join(""),plan.notes.join(""));
    for(const sheet of sheets){
      const bounds=[...sheet.frames.map(f=>box(f,8)),...sheet.captions.map(c=>box(c))];
      for(const frame of sheet.frames){
        const original=profiles.find(p=>p.id===frame.id);
        if(original.semantic) assert.ok(Math.abs(frame.width/frame.height-original.aspect)<1e-6);
        assert.equal(sheet.captions.find(c=>c.frameId===frame.id)?.lines.join("")??"",plan.photos.find(p=>p.id===frame.id).caption);
      }
      bounds.forEach(([x,y,r,b],i)=>{
        assert.ok(x>0 && r<620 && y>105 && b<sheet.noteTop);
        for(const [x2,y2,r2,b2] of bounds.slice(i+1)) assert.ok(r<=x2 || r2<=x || b<=y2 || b2<=y,JSON.stringify({layoutStyle,n,t,bounds}));
      });
    }
  }
  assert.deepEqual([...pages].sort(),[1,2]);
});
test("Chinese punctuation wraps with its preceding character",()=>{
  const profiles=["a","b","c"].map(id=>({id,aspect:1}));
  const photos=profiles.map(({id})=>({id,caption:"一二三四五六七八九，".repeat(7),role:"support",region:"center"}));
  const sheets=layoutJournal({layoutStyle:"airy",photos,notes:[]},profiles,measure);
  for (const sheet of sheets) for (const {lines} of sheet.captions) assert.ok(lines.every(line=>!line.startsWith("，")));
});
test("duplicate photo references are rejected",()=>{
  assert.throws(()=>layoutJournal({photos:[{id:"a"},{id:"a"}]},[{id:"a"},{id:"b"}],measure),/mapping/);
});
