import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  audible, awardCue, bloomClip, bloomSettings, createBloomGate, readBloomChoice, stepCue,
  type BloomPreferences, type BloomTouch,
} from "../src/live/plus/monthly/bloomSoundModel.ts";

const app: BloomPreferences = { sound: "full", soundStyle: "zumurrud", haptics: true };
const touches: BloomTouch[] = ["active", "dial0", "dial1", "edge", "open", "petals", "sweep", "notch", "tap", "soft", "wait"];

test("Bloom inherits application preferences and cannot override either global mute", () => {
  const local = readBloomChoice(null);
  assert.equal(bloomSettings(app, local).style, "zumurrud");
  assert.equal(bloomSettings({ ...app, soundStyle: "dhahab" }, local).style, "dhahab");
  assert.equal(bloomSettings(app, { ...local, muted: true }).haptics, true);
  assert.equal(bloomSettings({ ...app, haptics: false }, { haptics: true }).haptics, false);
  assert.equal(bloomSettings({ ...app, sound: "off" }, { muted: false, level: "full" }).level, "off");
  assert.equal(bloomSettings({ ...app, sound: "moments" }, { level: "full" }).level, "moments");
  assert.equal(bloomSettings(app, { level: "moments", muted: true }).level, "off");
  assert.equal(bloomSettings(app, { level: "moments", muted: false }).level, "moments");
  assert.equal(bloomSettings(app, { haptics: false }).level, "full");
  assert.equal(readBloomChoice({ volume: 235 }).volume, 100);
  assert.equal(readBloomChoice({ volume: -1 }).volume, 10);
  assert.equal(readBloomChoice({ volume: NaN }).volume, undefined);
});

test("only verified milestones and receipts are audible in moments mode", () => {
  for (const cue of [...touches, "paper0", "on"] as const) {
    assert.equal(audible("full", cue), true);
    assert.equal(audible("moments", cue), false);
    assert.equal(audible("off", cue), false);
  }
  for (let count = 1; count <= 8; count++) {
    for (let i = 1; i <= count; i++) {
      const cue = stepCue(i, count);
      assert.equal(cue === "step4", i === count);
      assert.equal(audible("moments", cue), true);
      assert.equal(audible("off", cue), false);
    }
  }
  assert.equal(awardCue(), "award0");
  assert.deepEqual(["points", "cash", "product_delivery", "product_credit"].map(awardCue), ["award0", "award1", "award2", "award3"]);
  assert.equal(audible("moments", awardCue()), true);
  assert.equal(audible("off", awardCue()), false);
});

test("scratch variants rotate behind one gate without holding up a threshold or celebration", () => {
  const gate = createBloomGate();
  assert.equal(gate.pass("paper0", 0), true);
  assert.equal(gate.pass("paper1", 68), false);
  assert.equal(gate.pass("paper2", 69), true);
  assert.equal(gate.pass("edge", 69), true);
  assert.equal(gate.pass("step1", 69), true);
  assert.equal(gate.pass("notch", 70), true);
  assert.equal(gate.pass("notch", 120), false);
  assert.equal(gate.pass("notch", 121), true);
  assert.deepEqual(Array.from({ length: 5 }, () => gate.nextPaper()), ["paper0", "paper1", "paper2", "paper3", "paper0"]);
});

test("both styles resolve every cue to an independent, fast-start AAC clip within budget", () => {
  const expected = new Set<string>();
  const gate = createBloomGate();
  for (const style of ["zumurrud", "dhahab"] as const) {
    for (const key of [...touches, "on"] as const) expected.add(bloomClip(key, style));
    for (let i = 1; i <= 4; i++) {
      expected.add(bloomClip(stepCue(i, 4), style));
      expected.add(bloomClip(gate.nextPaper(), style));
    }
    for (const kind of ["points", "cash", "product_delivery", "invoice_percent"]) expected.add(bloomClip(awardCue(kind), style));
  }
  const root = path.join(import.meta.dirname, "..");
  const directory = path.join(root, "assets/bloom");
  const map = readFileSync(path.join(root, "src/live/plus/monthly/bloomClips.ts"), "utf8");
  assert.equal(expected.size, 40);
  assert.deepEqual(readdirSync(directory).sort(), [...expected].map((name) => name + ".m4a").sort());
  let bytes = 0;
  for (const name of expected) {
    assert.ok(map.includes(name + ': require("../../../../assets/bloom/' + name + '.m4a")'));
    const clip = readFileSync(path.join(directory, name + ".m4a"));
    assert.ok(clip.includes("mp4a") && clip.indexOf("moov") > 0 && clip.indexOf("moov") < clip.indexOf("mdat"), name);
    bytes += clip.length;
  }
  assert.ok(bytes < 320 * 1024);
});
