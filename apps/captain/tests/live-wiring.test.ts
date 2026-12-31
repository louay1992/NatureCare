import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { liveBus, watchReading } from "../src/services/liveBus.ts";

// The native wiring of the captain live channel (captain-live.js, docs/captain-realtime-performance.ar.md). React
// Native cannot run here, so the hook's source is checked for the contract and the bus is exercised directly.
const hook = readFileSync(new URL("../src/services/useCaptain.ts", import.meta.url), "utf8");
const express = readFileSync(new URL("../src/ui/useExpress.ts", import.meta.url), "utf8");

test("the captain joins only his private Broadcast topic, never public postgres_changes", () => {
  // The private Broadcast channel is captain-live.js's transport, shared with the web app (tests/captain-live-transport.test.cjs).
  assert.match(hook, /transport: withPaymentSignals\(createTransport\(client as unknown as RealtimeClientLike\)\),/);
  assert.doesNotMatch(hook, /client\.channel\(/, "no channel of its own");
  assert.doesNotMatch(hook, /postgres_changes/);
  assert.doesNotMatch(hook, /captain-native-/);
  assert.match(hook, /controller\.start\(captainId\)/);
});

test("the 20 s full refresh runs only while the live controller does not cover the data", () => {
  assert.match(hook, /if \(canSync\(\) && online\.current && !covered\(liveState\.current\)\) void refresh\(\);/);
  assert.match(hook, /event === "TOKEN_REFRESHED" && covered\(liveState\.current\)\)[\s\S]{0,200}renewLease/);
  assert.match(hook, /live\.current\?\.foreground\(false\)/, "background closes the channel");
  assert.match(hook, /if \(covered\(liveState\.current\)\) live\.current\?\.foreground\(true\);\s*else void refresh\(\);/);
});

test("the Express panel and the replies keep only a 15-minute read while the controller covers them", () => {
  liveBus.setState("off");
  assert.equal(liveBus.period(15000), 15000);
  const seen: string[] = [];
  const off = liveBus.on((kind) => seen.push(kind));
  liveBus.setState("live");
  assert.equal(liveBus.period(30000), 15 * 60_000);
  liveBus.setState("fallback");
  assert.equal(liveBus.period(30000), 15 * 60_000, "the controller's 20 s digest covers Express meanwhile");
  liveBus.setState("legacy");
  assert.equal(liveBus.period(30000), 30000, "an older server keeps the panel's own poll");
  off();
  assert.deepEqual(seen, ["state", "state"], "re-arm only when coverage changes");
  assert.match(express, /liveBus\.period\(orderId \? 15000 : 30000\)/);
  assert.match(express, /kind === "express"/);
});

const app = readFileSync(new URL("../src/ui/CaptainApp.tsx", import.meta.url), "utf8");

// Review of claude/perf-captain-realtime (2026-12-19): reliability of the native wiring.
test("his own write while live reads the small lists the digest does not cover, and order actions name their order", () => {
  assert.match(hook, /const followLive = async \(\) => \{[\s\S]{0,300}readExtras\(now\.owner, now\.captain\.id\)[\s\S]{0,120}if \(!touched\) await live\.current\?\.check\(\);/);
  assert.match(hook, /if \(!ownChange\(touched\)\) void refreshAfterChange\(\);\s*else void followLive\(\);/);
  assert.match(app, /api\.markRead\(ids\), \(snap\) => \(\{[\s\S]{0,300}read_by: \[\.\.\.\(n\.read_by \|\| \[\]\), me\][\s\S]{0,40}"patched"\)/, "a read mark is patched locally");
  assert.match(app, /api\.editOrder\(o\.id, items, note, dropGifts\), undefined, \{ kind: "order", id: o\.id \}\)/);
  assert.ok((app.match(/\{ kind: "order", id: o\.id \}/g) || []).length >= 4, "status, plan, start with plan and edit name their order");
});

test("the order lane uses the shared helpers, failed lanes are named back, and a dropped full load runs once more", () => {
  assert.match(hook, /const plan = ordersPlan\(current\.current\?\.orders \|\| \[\], delta\);/);
  assert.match(hook, /ordersMerge\(x\.orders, plan\.stale, rows as/);
  assert.match(hook, /readOrders\(owner, captain\.id, ctx\.from\.orders \?\? null\)/, "reads start at the margin cursor");
  assert.match(hook, /catch \{\s*failed\.push\(lane\);\s*\}[\s\S]{0,60}return \{ failed \};/);
  assert.match(hook, /if \(!result && patched && !again\.current/);
});

test("a burst invalidates a mounted reader once, never other lanes, paused or disposed screens",async()=>{
  liveBus.setState("live");
  let reads=0;
  const off=watchReading("invoices",()=>reads++,5);
  const wait=()=>new Promise(resolve=>setTimeout(resolve,25));
  try {
    liveBus.emit("stock",null);
    await wait();
    assert.equal(reads,0);
    for(let n=0;n<40;n++)liveBus.emit("invoices",String(n));
    await wait();
    assert.equal(reads,1);
    liveBus.emit("invoices","old");
    liveBus.setState("paused");
    await wait();
    assert.equal(reads,1);
    liveBus.setState("live");
    liveBus.emit("invoices","exit");
    off();
    await wait();
    assert.equal(reads,1);
  } finally {off();liveBus.setState("off");}
});
