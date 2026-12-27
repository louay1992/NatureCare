import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import path from "node:path";
const source=readFileSync(new URL("../metro.config.js",import.meta.url),"utf8");
type Resolver=(context:{originModulePath:string;resolveRequest:()=>unknown},name:string,platform:string)=>unknown;
function config(env:Record<string,string>) {
  const module={exports:{resolver:{} as {resolveRequest?:Resolver}}};
  runInNewContext(source,{module,__dirname:"/isolated/marketer",process:{env},require:(name:string)=>{
    if(name==="./build/plus-surface.cjs") return (root:string)=>assert.equal(root,"/isolated/marketer");
    if(name==="node:path") return path;
    if(name==="./build/studio.cjs") return ()=>{};
    if(name==="expo/metro-config") return {getDefaultConfig:()=>({resolver:{}})};
    throw Error(name);
  }});
  return module.exports;
}
test("production Metro never aliases notification transport and rejects a fixture pointed at production",()=>{
  assert.equal(config({}).resolver.resolveRequest,undefined);
  assert.throws(()=>config({EXPO_PUBLIC_ACCEPTANCE_LOCAL:"1",EXPO_PUBLIC_SUPABASE_URL:"https://kppfaheorfkpifihjcpw.supabase.co"}),/isolated/);
});
test("only the local acceptance push caller receives the fixture; its own imports keep real native APIs",()=>{
  const resolve=config({EXPO_PUBLIC_ACCEPTANCE_LOCAL:"1",EXPO_PUBLIC_SUPABASE_URL:"http://10.0.2.2:54321"}).resolver.resolveRequest!;
  const context={originModulePath:"/isolated/marketer/src/live/push.ts",resolveRequest:()=>"real-native-notifications"};
  assert.equal((resolve(context,"expo-notifications","android") as {filePath:string}).filePath,"/isolated/marketer/tests/fixtures/notifications.acceptance.ts");
  assert.equal(resolve({...context,originModulePath:"/isolated/marketer/tests/fixtures/notifications.acceptance.ts"},"expo-notifications","android"),"real-native-notifications");
});
