import assert from "node:assert/strict";
import test from "node:test";
import { wheelChanceStep, turnShares, wheelJourney, wheelOdds } from "../src/live/plus/wheelJourney.ts";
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

test("configured odds keep both special classes separate, including the final turn",()=>{
  for(const [grand,choice,ordinary] of [[0,0,100],[2.5,2.5,95],[25,25,50],[40,40,20],[0.01,99.98,.01],[31.15,68.85,0]])
    assert.deepEqual(turnShares({grand,choice}),{grand,choice,ordinary,guaranteed:ordinary===0});
});

test("growth copy compares consecutive draws even before the first spin is earned",()=>{
  const rates=[0,2.5,25,40,50].map(n=>({grand:n,choice:n}));
  for(const [i,current,next] of [[0,0,5],[1,5,50],[2,50,80],[3,80,100]]){
    const step=wheelChanceStep(rates,i);
    assert.equal(step?.current,current);
    assert.equal(step?.next,next);
    assert.match(step!.message,/مع كل دورة مجانية.*الجائزة الكبرى أو اختيار هديتكِ بنفسكِ/);
  }
  for(const used of [4,5])assert.equal(wheelChanceStep(rates,used),null);
  assert.equal(wheelChanceStep(undefined,0),null);
});
test("no promise on a plateau, a drop or a campaign without the relevant reward",()=>{
  const rates=[0,0,1.15,0].map(choice=>({grand:0,choice}));
  assert.equal(wheelChanceStep(rates,0),null);
  assert.equal(wheelChanceStep(rates,2),null);
  const step=wheelChanceStep(rates,1);
  assert.match(step!.message,/الدورة المجانية التالية.*اختيار هديتكِ/);
  assert.doesNotMatch(step!.message,/كل دورة|الكبرى/);
  assert.equal(step!.next,1.15);
  assert.equal(wheelChanceStep([{grand:.1,choice:.2},{grand:0,choice:.3}],0),null);
  assert.doesNotMatch(wheelChanceStep([rates[0],{grand:5,choice:0}],0)!.message,/اختيار/);
});
