import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

type Tracking = typeof import("../src/live/tracking.ts").tracking;
type Push = typeof import("../src/live/push.ts").push;
function load<T>(file: string, mocks: Record<string, unknown>, globals: Record<string, unknown> = {}): T {
  const code=ts.transpileModule(readFileSync(new URL("../src/live/"+file,import.meta.url),"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},
  }).outputText;
  const exports={};
  runInNewContext(code,{exports,require:(name: string)=>{
    if (!(name in mocks)) throw Error("Unexpected dependency: "+name);
    return mocks[name];
  },...globals});
  return exports as T;
}
function setup() {
  const values=new Map<string,unknown>();
  const state={owner:"marketer-a",bound:false,binding:"",nativeBinding:"",configuration:undefined as unknown[]|undefined,unbindFailures:0,binds:0,dismissed:0};
  const calls: Array<{name: string;args: Record<string,unknown>}>=[];
  const native={
    clear(){state.nativeBinding="";state.configuration=undefined;},
    bind(_owner: string,binding: string){native.clear();state.nativeBinding=binding;},
    configure(...args: unknown[]){state.configuration=args;},
  };
  const vault={get:async(key: string)=>values.get(key),set:async(key: string,value: unknown)=>{values.set(key,value);}};
  const client={auth:{getSession:async()=>({data:{session:{user:{id:state.owner},access_token:"synthetic-session"}}})},
    rpc:async(name: string,args: Record<string,unknown>)=>{calls.push({name,args});return {error:null};}};
  const palette={heroFrom:"#00495F",heroTo:"#00698C",onHero:"#FFFFFF",heroMuted:"#D9EDF4"};
  const {tracking}=load<{tracking:Tracking}>("tracking.ts",{
    expo:{requireOptionalNativeModule:()=>native},"react-native":{Platform:{OS:"android"}},
    "./variant":{appVariant:"marketer"},"./api":{client},"./vault":{vault},"./storefront/notificationDestination":{},"../design/palettes":{schemes:{cerulean:{palette}}},
  });
  const notifications={
    setNotificationHandler(){},setNotificationChannelAsync:async()=>{},
    getPermissionsAsync:async()=>({granted:true,status:"granted"}),getDevicePushTokenAsync:async()=>({data:"synthetic-fcm-token"}),
    dismissAllNotificationsAsync:async()=>{state.dismissed++;},AndroidImportance:{HIGH:4},AndroidNotificationVisibility:{PRIVATE:0},
  };
  const {push}=load<{push:Push}>("push.ts",{
    "react-native":{Platform:{OS:"android"}},"expo-notifications":notifications,
    "expo-constants":{expoConfig:{extra:{firebaseConfigured:true}}},
    "expo-crypto":{randomUUID:()=>"synthetic-installation",getRandomBytesAsync:async()=>new Uint8Array(32)},
    "./variant":{appVariant:"marketer"},"./api":{client,server:{url:"https://isolated.test",key:"public-test-key"}},
    "./storefront/notificationDestination":{},"./web/routes":{},"./web/webPush":{webPush:{}},"./tracking":{tracking},"./vault":{vault},
  },{fetch:async(_url: string,options:{body:string})=>{
    const body=JSON.parse(options.body);
    if(body.action==="unbind") {
      if(state.unbindFailures-- > 0) throw Error("Network request failed");
      state.bound=false;
      return {ok:true,json:async()=>({ok:true})};
    }
    state.bound=true;state.binding="binding-"+(++state.binds);
    return {ok:true,json:async()=>({ok:true,saved:true,binding_id:state.binding,account_id:state.owner})};
  }});
  const appearance: Parameters<Tracking["configure"]>[3]={theme:"cerulean",textSize:"normal",corners:"soft",icons:"classic"};
  return {state,calls,tracking,push,appearance,values};
}

test("the real push/tracking modules disable, clear, and re-enable the binding with the selected theme and privacy preferences",async()=>{
  const {state,calls,tracking,push,appearance}=setup();
  tracking.configure(false,false,true,appearance,true);
  await push.enable();
  assert.equal((await push.status()).bound,true);
  assert.equal(state.nativeBinding,"binding-1");
  assert.equal(state.configuration?.[0],false);
  const selectedPalette=state.configuration?.[3];
  await push.disable();
  assert.equal(state.bound,false);
  assert.equal(state.nativeBinding,"");
  assert.equal(state.configuration,undefined);
  assert.equal((await push.status()).bound,false);
  assert.equal(state.dismissed,1);
  await push.enable();
  assert.equal((await push.status()).bound,true);
  assert.equal(state.nativeBinding,"binding-2");
  assert.equal(state.configuration?.[0],false,"re-enabling notifications must not turn on a disabled live card");
  assert.equal(state.configuration?.[3],selectedPalette,"selected theme must survive the notification off/on cycle");
  assert.equal(state.configuration?.[4],true,"reduced motion must survive");
  assert.equal(calls.filter(c=>c.name==="marketer_enable_tracking_notes").at(-1)?.args.p_enabled,false);
});

test("offline disabling invalidates the local binding immediately and retries unbinding before the next enable",async()=>{
  const {state,tracking,push,appearance,values}=setup();
  tracking.configure(true,false,true,appearance,false);
  await push.enable();
  const first=state.nativeBinding;
  state.unbindFailures=1;
  await push.disable();
  assert.equal(state.nativeBinding,"");
  assert.equal((await push.status()).bound,false);
  assert.equal((values.get("device") as {pendingUnbind:boolean}).pendingUnbind,true);
  await push.enable();
  assert.notEqual(state.nativeBinding,first);
  assert.equal((values.get("device") as {pendingUnbind:boolean}).pendingUnbind,false);
  assert.equal(state.configuration?.[2],true);
});

test("explicit account cleanup still discards the previous account's configuration and note consent",async()=>{
  const {state,calls,tracking,push,appearance}=setup();
  tracking.configure(true,true,true,appearance,false);
  await push.enable();
  await push.disable();
  tracking.clear(); // App's auth-state cleanup, distinct from toggling notifications.
  state.owner="marketer-b";
  await push.enable();
  assert.equal(state.configuration,undefined);
  assert.equal(calls.filter(c=>c.name==="marketer_enable_tracking_notes").at(-1)?.args.p_enabled,false);
});

test("an account left without «تسجيل الخروج» changes nothing on the phone (the web's forget is web-only)",async()=>{
  const {state,push,calls}=setup();
  await push.enable();
  const binding=state.nativeBinding;
  const before=calls.length;
  await push.forget();
  assert.equal(state.nativeBinding,binding,"the phone's binding is untouched");
  assert.equal(state.bound,true);
  assert.equal(state.dismissed,0);
  assert.equal(calls.length,before,"no server call");
});
