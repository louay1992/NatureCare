import test from "node:test";
import assert from "node:assert/strict";
import { readAppearance, defaultAppearance } from "../src/design/appearance.ts";
import { createAppearanceStore } from "../src/design/appearanceStore.ts";
import { appearanceFields } from "../src/live/storefront/draftFields.ts";
import { densityWasChosen, readStorefrontOptions } from "../src/live/storefront/preferences.ts";
import { draftChanges } from "../../../packages/naturecare-ui/src/draft.ts";
import { dockLayout, homeSeat, returnToDock, type JasmineDock } from "../src/live/plus/portal/jasmineDock.ts";

test("Jasmine is independent of old colours, icon style and corner profiles, and draft review shows the design",()=>{
  for (const entry of [undefined,"rose",{theme:"moss",interfaceStyle:"bogus"},{theme:"night",icons:"animated",corners:"crisp"}]){
    const value=readAppearance(entry);
    assert.equal(value.interfaceStyle ?? "jasmine","jasmine");
    const original=readAppearance({...value,interfaceStyle:"original"});
    assert.equal(original.interfaceStyle,"original");
    const changes=draftChanges(value,original,appearanceFields);
    assert.deepEqual(changes.map(c=>c.key),["interfaceStyle"]);
    assert.deepEqual(readAppearance({...original,interfaceStyle:"jasmine"}),value);
  }
});
test("a persisted original choice survives relaunch, another owner, cancellation and failed writes",async()=>{
  const entries=new Map<string,unknown>();
  const storage={get:async<T>(key:string)=>entries.get(key) as T,set:async(key:string,v:unknown)=>{entries.set(key,v);}};
  const a=createAppearanceStore(storage,"a");
  const before=readAppearance({interfaceStyle:"original",theme:"rose",icons:"animated",textSize:"larger"});
  await a.save(before);
  const b=createAppearanceStore(storage,"b");
  await b.load();
  assert.deepEqual(b.snapshot().shown,defaultAppearance);
  const reopened=createAppearanceStore({...storage,set:async()=>{throw new Error("unavailable");}},"a");
  await reopened.load();
  reopened.preview(defaultAppearance);
  assert.deepEqual(reopened.snapshot().saved,before);
  await assert.rejects(reopened.save(defaultAppearance));
  reopened.preview(undefined);
  assert.deepEqual(reopened.snapshot().shown,before);
  await a.save(defaultAppearance);
  assert.equal(a.snapshot().shown.interfaceStyle??"jasmine","jasmine");
});
test("the three team actions stay on screen and Plus can be put back beside the bag",()=>{
  const dock:JasmineDock={page:"account",team:{x:150,y:32},plus:{x:94,y:39}};
  for(const width of [320,360,390,430,760]){
    const layout=dockLayout(dock,width,580);
    assert.equal(layout.offsets.length,3);
    for (const p of layout.offsets) {
      assert.ok(p.x+layout.x>=50 && p.x+layout.x<=width-50);
      assert.ok(p.y+layout.y>=64 && p.y+layout.y<=540);
    }
  }
  assert.equal(returnToDock({x:300,y:71},dock),true);
  assert.equal(returnToDock({x:94,y:200},dock),false);
  assert.equal(returnToDock({x:94,y:44},{...dock,page:"home"}),true);
});
test("the home flower leaves when its place is under the header or below the screen, and never sits over other buttons",()=>{
  assert.deepEqual(homeSeat(300,344),{y:300,away:false});
  assert.equal(homeSeat(70,344).away,true);
  assert.equal(homeSeat(330,344).away,true);
  assert.equal(homeSeat(320,344).away,false,"it stays while the icons beside it can still be seen");
});
test("the compact cards saved without a choice are not her choice, a detailed one or a marked one is",()=>{
  assert.equal(densityWasChosen(undefined,"compact"),false);
  assert.equal(densityWasChosen(undefined,undefined),false);
  assert.equal(densityWasChosen(undefined,"detailed"),true);
  assert.equal(densityWasChosen(true,"compact"),true);
  assert.equal(densityWasChosen(false,"detailed"),false);
});
test("the motion of the home cards and counter is kept with her preferences, and an unknown value falls back",()=>{
  const fresh={transition:"leaf",roll:"polished",drum:true};
  assert.deepEqual(readStorefrontOptions().homeMotion,fresh);
  assert.deepEqual(readStorefrontOptions({homeMotion:{transition:"spin",roll:"x",drum:"y"}} as never).homeMotion,fresh);
  const kept={transition:"dissolve",roll:"still",drum:false} as const;
  assert.deepEqual(readStorefrontOptions({homeMotion:kept}).homeMotion,kept);
});
