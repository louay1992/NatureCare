import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { liveBus } from "../src/services/liveBus.ts";

// The native wiring of the captain live channel (captain-live.js, docs/captain-realtime-performance.ar.md). React
// Native cannot run here, so the hook's source is checked for the contract and the bus is exercised directly.
const hook = readFileSync(new URL("../src/services/useCaptain.ts", import.meta.url), "utf8");
const express = readFileSync(new URL("../src/ui/Express.tsx", import.meta.url), "utf8");

test("the captain joins only his private Broadcast topic, never public postgres_changes", () => {
  assert.match(hook, /client\.channel\(topic, \{ config: \{ private: true \} \}\)/);
  assert.match(hook, /channel\.on\("broadcast", \{ event: "changed" \}/);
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
