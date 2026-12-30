import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { readTicket, receipt, ticketNotice, ticketTheme, unavailable, type Ticket, type TicketRef } from "../src/live/plus/unified/ticket.ts";
import { createTicketQueue } from "../src/live/plus/unified/ticketQueue.ts";
import { createTicketBridge, ticketDocumentOrigin } from "../src/live/plus/unified/ticketBridge.ts";
import { notificationDestination, trackingDestination, trackingScheme } from "../src/live/storefront/notificationDestination.ts";
import { cleanDeepLink } from "../src/live/web/routes.ts";
import { notificationSync } from "../src/live/workspaceSync.ts";
import type { DrawState } from "../src/live/plus/unified/drawApi.ts";

const id = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const uid = "4b8e6c1a-2f3d-4e5a-9b6c-7d8e9f0a1b2c";
const other = "a8d262ff-d3bf-4962-bee3-56eb1f046f0a";
const target = { id, uid };
const first: Ticket = {
  ...target, status: "attached", code: "100005", orderNo: "9431", amount: 5100, min: 500,
  deliveredAt: "2026-12-28T11:30:00Z", close: "2026-12-31T20:00:00Z", count: 3, waiting: 1, unseen: 0,
  name: "قرعة المبيعات", firstName: "ندى", rule: "order", seq: 1,
};
const saved: Ticket = { ...first, status: "saved" };
const done: Ticket = { ...saved, status: "deposited", count: 4, waiting: 0 };
const confirmed = { id, count: 4, waiting: 0, tickets: [{ uid, code: first.code, deposited: true }] } as DrawState;
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

test("an inbox tap, Android and web all name one ticket in one round, and remove the full deep link", () => {
  const link = "/marketer.html?notification=1&plus_campaign=" + id + "&plus_ticket=" + uid;
  const destination = { kind: "plus-ticket", ...target };
  assert.deepEqual(ticketNotice({kind: "points", plus_activity: "draw", plus_campaign: id, plus_ticket: uid}), target);
  assert.equal(ticketNotice({kind: "points", plus_activity: "draw", plus_campaign: id}), null);
  assert.deepEqual(notificationDestination(link), destination);
  assert.deepEqual(notificationSync(notificationDestination(link)!), { workspace: false, lanes: ["notices", "club"] });
  for (const app of ["marketer", "supervisor"] as const) {
    const uri = trackingScheme(app) + "://tracking?binding=" + other + "&destination=" + encodeURIComponent(link);
    assert.deepEqual(trackingDestination(uri, app), { binding: other, destination });
    assert.equal(cleanDeepLink("https://web.nature-care.net" + link + "&app_scope=" + app + "&binding_id=" + other), "/marketer.html");
  }
  for (const invalid of [link.replace(uid,"bad"), link.replace(id,"bad"), link + "&plus_ticket=" + uid, link + "&order=" + uid,
    link + "&club=goals", link.replace("notification=1","notification=0"), "https://unsafe.invalid" + link]) {
    assert.equal(notificationDestination(invalid), null, invalid);
  }
});

test("the approved theme follows the storefront option and a mismatched receipt never increments the count", () => {
  assert.equal(ticketTheme({theme: "nature"}, false), "original");
  assert.equal(ticketTheme({interfaceStyle:"original"}, true), "original");
  assert.equal(ticketTheme({interfaceStyle:"jasmine"}, true), "jasmine");
  assert.equal(ticketTheme({theme:"nature"}, true), "jasmine");
  assert.deepEqual(readTicket({ ...first, firstName: "ندى كامل", unused: 2 }, target), first);
  assert.throws(() => readTicket({ ...first, uid: other }, target));
  assert.throws(() => readTicket({ ...first, count: -1 }, target));
  assert.equal(readTicket(null), null);
  assert.deepEqual(receipt(saved, confirmed), done);
  for (const changed of [{id:other}, {tickets:[]}, {tickets:[{uid:other,code:first.code,deposited:true}]},
    {tickets:[{uid,code:first.code,deposited:false}]}]) assert.throws(() => receipt(saved, { ...confirmed, ...changed }));
});

test("launch defers to the push, old notices reopen the right receipt, and a saved ticket goes straight to the draw", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const calls: (TicketRef | undefined)[] = [], displayed: (Ticket | null)[] = [], jumps: TicketRef[] = [];
  const queue = createTicketQueue({
    read: async ref => { calls.push(ref); return calls.length === 1 ? first : calls.length === 2 ? saved : done; },
    saved: ref => jumps.push(ref), present: value => displayed.push(value), problem: message => assert.fail(message),
  });
  queue.wake(true, true, false);
  t.mock.timers.tick(1000);
  assert.equal(calls.length, 0);
  queue.wake(true, true, true);
  queue.open(target);
  queue.open(target);
  await settle();
  t.mock.timers.tick(1000);
  queue.open(target);
  assert.deepEqual(calls, [target]);
  assert.deepEqual(displayed, [first]);
  queue.close(first);
  queue.open(target);
  await settle();
  assert.deepEqual(jumps, [saved]);
  assert.deepEqual(displayed, [first, null]);
  queue.open(target);
  await settle();
  assert.deepEqual(displayed, [first, null, done]);
  queue.stop();
});

test("new tickets appear one by one only on an idle surface and a late account response is ignored", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const displayed: (Ticket | null)[] = [];
  let calls = 0;
  let active: AbortSignal | undefined;
  const queue = createTicketQueue({
    read: async (_, signal) => { active = signal; calls++; return calls === 1 ? {...first, unseen:1} : {...first,uid:other}; },
    saved: () => assert.fail(), present: value => displayed.push(value), problem: message => assert.fail(message),
  });
  queue.wake(true, false, true);
  t.mock.timers.tick(600);
  assert.equal(calls, 0);
  queue.wake(true, true);
  t.mock.timers.tick(600);
  await settle();
  t.mock.timers.tick(600);
  assert.equal(calls, 1);
  queue.close(first);
  t.mock.timers.tick(600);
  await settle();
  assert.equal(calls, 2);
  assert.deepEqual(displayed.map(item => item?.uid), [uid, undefined, other]);
  queue.close({ ...first,uid:other });
  queue.open(target);
  queue.stop();
  await settle();
  assert.equal(active?.aborted, true);
  assert.equal(displayed.length, 4);
});

test("the surface can only tear then deposit its own coupon once, and closing aborts a pending answer", async () => {
  const messages: Record<string, unknown>[] = [];
  const actions: string[] = [];
  const bridge = createTicketBridge({
    initial: first, settings:{theme:"jasmine",mute:false,reduce:true,hideAmounts:false,haptics:false},
    send: raw => messages.push(JSON.parse(raw)), close: () => {}, ready: () => {},
    apply: async (ticket, action) => {
      assert.equal(ticket.uid,uid);
      actions.push(action);
      return action === "tear" ? saved : done;
    },
  });
  const op = (n:number,action:string) => bridge.receive(JSON.stringify({kind:"request",n,action,uid:other,all:true}));
  op(1,"tear");
  bridge.receive('{"kind":"ready"}');
  bridge.receive('{"kind":"ready"}');
  op(1,"deposit");
  op(2,"claim");
  op(3,"tear");
  op(3,"tear");
  op(4,"deposit");
  await settle();
  op(5,"deposit");
  op(5,"deposit");
  await settle();
  assert.deepEqual(actions, ["tear","deposit"]);
  assert.deepEqual(messages.at(-1)?.value,done);
  assert.equal(messages.filter(m=>m.kind==="open").length,1);
  bridge.stop();
  const previous=messages.length;
  let pending: AbortSignal | undefined;
  const leaving = createTicketBridge({
    initial:first,settings:{theme:"original",mute:true,reduce:false,hideAmounts:true,haptics:true},
    close:()=>{}, ready:()=>{},send:raw=>messages.push(JSON.parse(raw)),
    apply:async (_,__,signal)=>{pending=signal;return saved;},
  });
  leaving.receive('{"kind":"ready"}');
  leaving.receive('{"kind":"request","action":"tear","n":1}');
  leaving.receive('{"kind":"close"}');
  await settle();
  assert.equal(pending?.aborted,true);
  assert.equal(messages.length,previous+1);
});

test("a lost deposit response is recovered by one scoped read without repeating the write", async () => {
  const source = readFileSync(new URL("../src/live/plus/unified/ticketApi.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const api = {} as typeof import("../src/live/plus/unified/ticketApi.ts");
  const calls: string[] = [];
  let recovered: Ticket|null = done;
  const files: Record<string, unknown> = {
    "../../api": {rpc: async(name:string,args:{ p_action:string; p_ticket:string; p_campaign:string })=>{
      assert.equal(name,"marketer_plus_tear"); assert.equal(args.p_campaign,id); assert.equal(args.p_ticket,uid);
      calls.push(args.p_action);return recovered;
    }},
    "./drawApi": {drawRequest:async(action:string,params:{id:string;uid:string})=>{
      assert.equal(params.id,id);assert.equal(params.uid,uid);
      calls.push(action);throw Error("lost");
    }},
    "./ticket": { readTicket, receipt, unavailable },
  };
  runInNewContext(code, {exports:api,require:(path:string)=>files[path]});
  const signal=new AbortController().signal;
  assert.deepEqual(await api.applyTicket(saved,"deposit",signal),done);
  assert.deepEqual(calls,["deposit","open"]);
  recovered=null;
  await assert.rejects(api.applyTicket(saved,"deposit",signal));
  assert.deepEqual(calls,["deposit","open","deposit","open"]);
});


test("Android accepts supervisor cold and warm taps only for this phone and the active seller", async () => {
  const source = readFileSync(new URL("../src/live/tracking.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const api = {} as typeof import("../src/live/tracking.ts");
  const url = trackingScheme("supervisor") + "://tracking?binding=" + other + "&destination=" +
    encodeURIComponent("/marketer.html?notification=1&plus_campaign=" + id + "&plus_ticket=" + uid);
  const device = { owner: "seller", binding: other };
  let account = device.owner;
  let tap: ((event: { url: string }) => void) | undefined;
  const listener = {remove: () => { tap = undefined; }};
  const files: Record<string, unknown> = {
    "./variant": {appVariant: "supervisor"},
    "expo": {requireOptionalNativeModule: () => ({addListener: () => listener})},
    "react-native": {Platform: {OS:"android"}, Linking:{
      getInitialURL: async () => url,
      addEventListener: (_: string, callback: typeof tap) => { tap = callback; return listener; },
    }},
    "./api": {client: {auth: {getSession: async () => ({data:{session:{user:{id:account}}}})}}},
    "./vault": {vault: {get: async () => device}},
    "./storefront/notificationDestination": { trackingDestination },
    "../design/palettes": {},
  };
  runInNewContext(code, {exports:api, require:(path:string) => files[path]});
  const opened: unknown[] = [];
  const stop = api.tracking.listen(target => opened.push(target), () => {});
  await settle();
  const destination = {kind:"plus-ticket", id, uid};
  assert.deepEqual(opened, [destination]);
  tap?.({url:url.replace(other,uid)});
  tap?.({url:url.replace(trackingScheme("supervisor"),trackingScheme("marketer"))});
  await settle();
  account = "someone-else";
  tap?.({url});
  await settle();
  assert.deepEqual(opened, [destination]);
  account = device.owner;
  tap?.({url});
  await settle();
  assert.deepEqual(opened, [destination,destination]);
  stop();
});

test("the static ticket handles both Android message APIs without trusting remote pages", () => {
  for (const url of ["null", "about:blank", "", null, undefined]) assert.equal(ticketDocumentOrigin(url), true);
  for (const url of ["null.invalid", "about:blank#x", "https://example.invalid", "file:///tmp/x", "data:text/html,x"]) {
    assert.equal(ticketDocumentOrigin(url), false);
  }
});

test("the next ticket can load after the web chunk failed once in the same session", async () => {
  const {createRequire} = await import("node:module");
  const load = createRequire(import.meta.url);
  const React = load("react");
  const {renderToReadableStream} = load("react-dom/server");
  const source = readFileSync(new URL("../src/live/plus/unified/TicketRoom.tsx", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {compilerOptions:{
    module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX, esModuleInterop:true,
  }}).outputText;
  const container = ({children}: {children: unknown}) => children;
  const stub = () => null;
  const files: Record<string, unknown> = {
    react: React, "react/jsx-runtime": load("react/jsx-runtime"),
    "react-native": {Modal:container, View:container, ActivityIndicator:stub, StyleSheet:{create:(s:unknown)=>s}},
    "@naturecare/ui": {ToastLayer:stub}, "react-native-safe-area-context": {SafeAreaView:container},
    "../../../design/kit": {Button:stub,Txt:stub}, "../../../design/Theme": {useAppearance:stub},
    "../../../design/appearance": {}, "../../../design/motion": {useReducedMotionSetting:stub},
    "../../../sound/SoundProvider": {useSoundEnabled:stub}, "../../web/history": {useWebBack:stub},
    "./ticket": {ticketTheme:stub},
  };
  const room = {} as Record<string,unknown>;
  let attempts = 0;
  runInNewContext(code, {exports:room, require:(name:string)=>{
    if (name !== "./TicketSurface") return files[name];
    if (++attempts === 1) throw Error("offline");
    return ({initial}:{initial:Ticket}) => initial.uid;
  }});
  const failures:string[] = [];
  const open = async (ticket:Ticket) => {
    const stream = await renderToReadableStream(React.createElement(room.default,{ticket}), {
      onError:(e:Error)=>{ failures.push(e.message); },
    });
    await stream.allReady;
    return new Response(stream).text();
  };
  await open(first);
  assert.deepEqual(failures, ["offline"]);
  const reopened = await open({...first,uid:other});
  assert.equal(attempts,2);
  assert.ok(reopened.includes(other));
  assert.deepEqual(failures, ["offline"]);
});
