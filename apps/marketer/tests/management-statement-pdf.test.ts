import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { createStatementPDF } from "../src/live/management/statementDocument.ts";
import type { SalesStatement, SalesMovement } from "../src/live/management/statementData.ts";

const fonts: [Uint8Array,Uint8Array] = [
  readFileSync(new URL("../assets/fonts/Arabic-Regular.ttf",import.meta.url)),
  readFileSync(new URL("../assets/fonts/Arabic-Bold.ttf",import.meta.url)),
];

function dataset(count: number): SalesStatement {
  const rows: SalesMovement[] = Array.from({length:count},(_,i)=>({
    uid:String(i+1),at:"2026-12-31T21:01:00.000Z",kind:"profit",rawKind:"order_profit",source:3,
    orderId:"order-"+i,order:500000+i,ref:String(500000+i),team:"الفريق ألف وأربع مائة وخمس وسبعون",
    teamId:"A",teamNumber:1475,supervisor:"ليان حمزة",route:"رنا",delta:320.25,face:320.25,base:32025,
    before:10000+320.25*i,after:10000+320.25*(i+1),original:null,fee:null,reason:null,customer:null,
  }));
  const total=count*320.25, end=total+10000;
  return {role:"general",rows,count,sums:[0,0,0,total],available:end,held:0,book:end,asOf:"v",delta:total,next:null,
    period:{from:"2026-12-03",to:"2027-01-01",open:10000,close:end,plus:total,minus:0,heldOpen:0,heldClose:0,
      heldIn:0,heldOut:0,sums:[0,0,0,total]}};
}

// Check the real cross-reference offsets, both embedded Arabic faces, and decoded text operators.
test("searchable statement preserves all 1,826 order references, signed fractions and Damascus timestamps",async()=>{
  const data=dataset(1826);
  const file=await createStatementPDF("هديل",data,"",fonts,new AbortController().signal);
  const raw=Buffer.from(file).toString("latin1");
  assert.ok(raw.startsWith("%PDF-1.7"));
  const start=Number(raw.match(/startxref\n(\d+)\n%%EOF/)![1]);
  const table=raw.slice(start).split("\n");
  assert.equal(table[0],"xref");
  const size=Number(table[1].split(" ")[1]);
  const streams:string[]=[];
  for(let id=1;id<size;id++){
    const offset=Number(table[id+2].slice(0,10));
    assert.ok(raw.startsWith(id+" 0 obj\n",offset));
    const header=raw.slice(offset,raw.indexOf("\n",raw.indexOf("\n",offset)+1));
    if(!header.includes("/Length "))continue;
    const at=raw.indexOf("\nstream\n",offset)+8;
    const end=at+Number(header.match(/\/Length (\d+)/)![1]);
    assert.ok(raw.startsWith("\nendstream",end));
    if (header.includes("/Length1"))continue;
    const bytes=file.subarray(at,end);
    streams.push(Buffer.from(header.includes("/FlateDecode") ? inflateSync(bytes) : bytes).toString("ascii"));
  }
  assert.equal(raw.match(/\/Type \/Page /g)?.length,115);
  assert.equal(raw.match(/\/FontFile2 /g)?.length,2);
  assert.equal(raw.match(/\/ToUnicode /g)?.length,2);
  assert.equal(streams.filter(x=>x.includes("begincmap")&&x.includes("<0627>")).length,2);
  const output=streams.flatMap(s=>Array.from(s.matchAll(/\/L[01] [\d.]+ Tf [^<\n]+<([a-f0-9]+)> Tj/g),x=>Buffer.from(x[1],"hex").toString("latin1")));
  assert.deepEqual(output.filter(x=>/^5\d{5}$/.test(x)),data.rows.map(x=>x.ref));
  assert.equal(output.filter(x=>x==="+320.25").length,data.count);
  assert.equal(output.filter(x=>x==="00:01").length,data.count);
  assert.equal(output.filter(x=>x==="-0").length,0);
});

test("export is withheld on cancellation or incomplete/out of order snapshots",async()=>{
  const c=new AbortController();
  const data=dataset(25);
  const pdf=(d:SalesStatement)=>createStatementPDF("هديل",d,"",fonts,c.signal);
  await assert.rejects(pdf({...data,next:"25"}),/مطابقة/);
  await assert.rejects(pdf({...data,count:26}),/مطابقة/);
  const changed=dataset(2);
  changed.rows[1].at="2026-12-30T00:00:00Z";
  await assert.rejects(pdf(changed),/مطابقة/);
  const running=pdf(data);
  c.abort();
  await assert.rejects(running,{name:"AbortError"});
  await assert.rejects(pdf(data),{name:"AbortError"});
});
