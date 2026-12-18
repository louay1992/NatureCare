import {test} from "node:test";
import assert from "node:assert/strict";
import {captureCode} from "../src/live/otpCapture.ts";

test("early and late SMS are consumed once; cancellation discards old receipts",()=>{
  for(const early of [false,true]){
    const codes:string[]=[];
    let stops=0;
    const reader=captureCode(()=>stops++);
    for(const bad of ["","12345","1234567","A12345"," 012345"]) reader.accept(bad);
    if(early) reader.accept("012345");
    reader.attach(code=>codes.push(code));
    reader.accept("012345");reader.accept("987654");reader.cancel();
    assert.deepEqual(codes,["012345"]);assert.equal(stops,1);
    const stale=captureCode(()=>stops++);
    stale.accept("112233");stale.cancel();stale.attach(code=>codes.push(code));stale.accept("221133");
    assert.deepEqual(codes,["012345"]);assert.equal(stops,2);
  }
});
