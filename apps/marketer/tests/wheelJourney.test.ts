import assert from "node:assert/strict";
import test from "node:test";
import { wheelJourney, wheelOdds } from "../src/live/plus/wheelJourney.ts";
test("a repeat counts fresh progress and preserves a secured choice after a return", () => {
 const w={threshold:3,bloom:{max_spins:5,guarantee_at:3},granted:3,used:2,spins:0};
 assert.equal(wheelJourney({...w,progress:8}).missing,1);
 assert.equal(wheelJourney({...w,progress:8}).held,true);
 assert.equal(wheelJourney({...w,progress:9,spins:1}).guaranteeNext,true);
 assert.equal(wheelJourney({...w,progress:9,spins:1}).done,0);
 assert.equal(wheelJourney({...w,progress:90}).earned,5);
 assert.equal(wheelJourney({...w,progress:90}).fraction,1);
 assert.equal(wheelJourney({...w,threshold:0.1,progress:0.3}).earned,3);
});
test("odds respect active weights including a zero, legacy counts and empty pools",()=>{
 assert.deepEqual(wheelOdds([{remaining:0},{remaining:0}]),[0,0]);
 assert.deepEqual(wheelOdds([{remaining:1},{remaining:3}]),[25,75]);
 assert.deepEqual(wheelOdds([{remaining:450,weight:0},{remaining:20,weight:1}]),[0,100]);
});
