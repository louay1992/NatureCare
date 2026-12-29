import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  allowedAction, emptyTransfer, progressPercent, receiveProgress,
} from "../src/live/updates/bloomProgress.ts";

const item = { code: 20100, size: 1000000, sha256: "a".repeat(64) };
const event = (bytes: number) => ({
  bytes, total: item.size, code: item.code, sha256: item.sha256, fraction: bytes / item.size,
});

test("bytes alone advance progress, independent of clock and connection speed", () => {
  const start = receiveProgress(item, emptyTransfer, event(0), 1000);
  const a = receiveProgress(item, start, event(370000), 2000);
  assert.equal(a.rate, 370000);
  const stalled = receiveProgress(item, a, event(370000), 90000);
  assert.equal(stalled.rate, 0);
  assert.equal(progressPercent(stalled.bytes, item.size, false), 37);
  const restarted = receiveProgress(item, stalled, event(0), 91000);
  assert.equal(restarted.rate, 0);
  assert.equal(restarted.bytes, 0);
  assert.equal(progressPercent(0, item.size, false), 0);
  assert.equal(progressPercent(0, 0, false), 0);
  assert.equal(progressPercent(290000, item.size, false), 29);
});

test("resume does not count the cached prefix as bandwidth, and stale releases are ignored", () => {
  const a = receiveProgress(item, emptyTransfer, event(500000), 20);
  assert.equal(a.rate, 0);
  assert.equal(receiveProgress(item, a, event(525000), 270).rate, 100000);
  for (const bad of [{ code: item.code + 1 }, { sha256: "b".repeat(64) }, { total: 999 },
    { bytes: -1 }, { bytes: NaN }, { bytes: item.size + 1 }]) {
    assert.equal(receiveProgress(item, a, { ...event(800000), ...bad }, 1000), a);
  }
  assert.equal(receiveProgress(item, emptyTransfer, { fraction: 0.6 }, 20).bytes, 600000);
});

test("a complete stream waits for actual package verification, even on a cache hit", () => {
  const done = receiveProgress(item, emptyTransfer, event(item.size), 1);
  assert.equal(done.verifying, true);
  assert.equal(progressPercent(done.bytes, item.size, false), 99);
  assert.equal(progressPercent(done.bytes, item.size, true), 100);
  assert.equal(progressPercent(0, item.size, true), 100);
  assert.equal(allowedAction("load", "pause"), true);
  assert.equal(allowedAction("verify", "pause"), false);
  assert.equal(allowedAction("pause", "download"), true);
  assert.equal(allowedAction("lost", "download"), true);
  assert.equal(allowedAction("verify", "install"), false);
  assert.equal(allowedAction("offer", "install"), false);
  assert.equal(allowedAction("ready", "install"), true);
  assert.equal(allowedAction("ready", "url"), false);
  assert.equal(allowedAction("install", "welcome"), false);
});

test("the V9 renderer contains no simulated updater, preview controls or external media", () => {
  const scene = readFileSync(new URL("../assets/updates/bloom-v9.html", import.meta.url), "utf8");
  assert.doesNotMatch(scene, /navigator\.connection|\.downlink|function session\(|s\.p\s*\+=|setInterval\(|<script src|https?:\/\//);
  assert.match(scene, /Object\.freeze\(\{sound:true,wind:25,dew:41,water:18,birds:90,violin:7,effects:70,power:100,reduce:false\}\)/);
  assert.match(scene, /window\.renderBloom=render/);
  assert.match(scene, /new Float32Array\(20\)/);
  assert.match(scene, /default-src 'none'/);
  assert.match(scene, /function sculpture\(/);
  assert.match(scene, /function soundscape\(/);
  assert.match(scene, /function moveLeaves\(/);
});

test("the scene uses the full original RGBA PNG, packaged only once", () => {
  const root = new URL("../", import.meta.url);
  const png = readFileSync(new URL("assets/updates/258338.png", root));
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), 1254);
  assert.equal(png.readUInt32BE(20), 1254);
  assert.equal(png[25], 6);
  const packed = readFileSync(new URL(".expo/bloom-v9.js", root), "utf8");
  const uri = "data:image/png;base64," + png.toString("base64");
  assert.equal(packed.split(uri).length, 2);
  assert.equal(packed.split("@@FLOWER@@").length, 2);
});
