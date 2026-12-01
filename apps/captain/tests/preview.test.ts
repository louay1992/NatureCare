import {test} from "node:test";
import assert from "node:assert/strict";
import {PreviewController,type PreviewDriver} from "../src/domain/preview.ts";
function setup(overrides:Partial<PreviewDriver>={}){
 let reloads=0,checks=0,fetches=0;
 const driver:PreviewDriver={enabled:()=>true,pending:()=>false,check:async()=>{checks++;return {isAvailable:true};},fetch:async()=>{fetches++;return {isNew:true};},reload:async()=>{reloads++;},...overrides};
 return {controller:new PreviewController(driver),counts:()=>({reloads,checks,fetches})};
}
test("preview checks and downloads but never reloads until the separate apply action",async()=>{
 const x=setup();await x.controller.restart();assert.equal(x.counts().reloads,0);
 await x.controller.check();assert.equal(x.controller.snapshot().phase,"ready");assert.equal(x.counts().reloads,0);
 await x.controller.check();assert.equal(x.counts().fetches,1);
 await x.controller.restart();assert.equal(x.counts().reloads,1);
});
test("concurrent preview requests cannot download or apply twice",async()=>{
 let finish:(v:{isAvailable:boolean})=>void=()=>{};
 const gate=new Promise<{isAvailable:boolean}>(resolve=>{finish=resolve;});
 const x=setup({check:()=>gate});const first=x.controller.check();await x.controller.check();finish({isAvailable:true});await first;
 await Promise.all([x.controller.restart(),x.controller.restart()]);assert.equal(x.counts().reloads,1);assert.equal(x.counts().fetches,1);
});
test("offline failures remain retryable and a failed restart retains the downloaded update",async()=>{
 let fail=true;const x=setup({check:async()=>{if(fail)throw Error("offline");return {isAvailable:true};},reload:async()=>{throw Error("reload");}});
 await x.controller.check();assert.equal(x.controller.snapshot().phase,"error");fail=false;
 await x.controller.check();await x.controller.restart();assert.equal(x.controller.snapshot().phase,"ready");
});
test("unavailable and disabled updates cannot produce a ready or success state",async()=>{
 const x=setup({check:async()=>({isAvailable:false})});await x.controller.check();assert.equal(x.controller.snapshot().phase,"current");assert.equal(x.counts().fetches,0);
 const y=setup({enabled:()=>false});await y.controller.check();assert.equal(y.controller.snapshot().phase,"error");assert.equal(y.counts().fetches,0);
});
test("cached pending update can be applied after revisiting and rejected downloads never restart",async()=>{
 const x=setup({pending:()=>true});await x.controller.check();assert.equal(x.controller.snapshot().phase,"ready");assert.equal(x.counts().checks,0);await x.controller.restart();assert.equal(x.counts().reloads,1);
 const y=setup({fetch:async()=>({isNew:false})});await y.controller.check();assert.equal(y.controller.snapshot().phase,"error");await y.controller.restart();assert.equal(y.counts().reloads,0);
});
