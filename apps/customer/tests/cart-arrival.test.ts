import test from "node:test";
import assert from "node:assert/strict";
import { trajectory } from "../src/cartArrival.ts";

test("preview 5 trajectory follows both high and low cart icons, with the approved timing and size", () => {
  for (const top of [20,720]) {
    const a = {top:244,left:92,width:120,height:92}, b = {top,left:180,width:32,height:36};
    const path = trajectory(a,b,1);
    assert.equal(path.x+24,152);
    assert.equal(path.y+24,290);
    assert.equal(path.frames.length,36);
    assert.equal(path.frames[0].opacity,1);
    assert.equal(path.frames[35].opacity,0);
    const match = path.frames[35].transform.match(/translate3d\((.+?)px,(.+?)px,/);
    assert.ok(match);
    assert.ok(Math.abs(Number(match[1])+152-196)<.001);
    assert.ok(Math.abs(Number(match[2])+290-top-18)<.001);
    assert.deepEqual([0,1,2,6,24].map(q => trajectory(a,b,q).duration),[422,422,434,482,482]);
  }
});
