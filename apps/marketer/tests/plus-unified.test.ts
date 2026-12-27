import test from "node:test";
import assert from "node:assert/strict";
import {insideFoil,readMask,saveMask} from "../src/live/plus/monthly/scratchMemory.ts";
import {activityRow,monthProgress} from "../src/live/plus/unified/activities.ts";
import {noticePlace} from "../src/live/plus/place.ts";
import {PLATES,sceneModel} from "../src/live/plus/unified/sceneModel.ts";
import {sceneIds} from "../src/live/plus/ambience/catalog.ts";
import type {DrawState} from "../src/live/plus/unified/drawApi.ts";
const id="321ed5b5-0446-43f9-ab55-2789bf52d844";
test("sales links bind the notice to the exact round",()=>{
 for(const activity of ["draw","wheel","month"]){
   assert.deepEqual(noticePlace({kind:"points",title:"انطلق النشاط",plus_activity:activity,plus_campaign:id}),{tab:"rewards",event:{activity,campaign:id}});
 }
 assert.equal(noticePlace({kind:"points",title:"انطلق النشاط",plus_activity:"draw",plus_campaign:"archive"}),null);
});
test("no shortcut for a scheduled, paused or ended campaign, regardless of earlier tickets",()=>{
 const state={active:true,id,cfg:{},phase:"open",activities:{month:id,wheel:id,monthDone:2,monthTotal:5}} as DrawState;
 assert.deepEqual(activityRow(state),{draw:true,wheel:true,month:true});
 assert.equal(monthProgress(state.activities),"2 من 5");
 for(const phase of ["away","paused","scheduled"] as const)assert.equal(activityRow({...state,phase}).draw,false);
 assert.deepEqual(activityRow(undefined),{draw:false,wheel:false,month:false});
});
test("scratch state is scoped to the owner, completion and foil dimensions",()=>{
 const mask={mask:"M30,40",cells:[1,0,1],count:2,percent:66};
 saveMask("account-a.step1.336x200",mask);
 mask.cells[0]=0;
 const old=readMask("account-a.step1.336x200")!;
 assert.equal(old.cells[0],1);old.cells[0]=0;
 assert.equal(readMask("account-a.step1.336x200")?.cells[0],1);
 assert.equal(readMask("account-b.step1.336x200"),null);
 assert.equal(readMask("account-a.step2.336x200"),null);
 assert.equal(readMask("account-a.step1.336x290"),null);
 assert.ok(insideFoil(1,1,200,120));
 for(const [x,y] of [[-1,2],[4,-1],[201,35],[0,121]])assert.ok(!insideFoil(x,y,200,120));
});
test("each approved scene has a unique plate and default card respects motion preferences",()=>{
 assert.equal(new Set([...sceneIds.map(id=>PLATES[id]),sceneModel(null,false).key,sceneModel(null,true).key]).size,17);
});
