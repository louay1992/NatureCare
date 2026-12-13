// The supervisor's cash reward card (owner's brief, section 7.1): its rules and what the card promises.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { REWARD_NOTE_MAX, rewardProblem } from "../src/live/supervisor/reward.ts";

const card = readFileSync(new URL("../src/live/supervisor/RewardCard.tsx", import.meta.url), "utf8");

test("the slide waits for an amount, two decimals at most, a short message and enough balance", () => {
  assert.equal(REWARD_NOTE_MAX, 150);
  assert.match(rewardProblem(0, ""), /مبلغ/);
  assert.match(rewardProblem(1.005, ""), /خانتين/);
  assert.match(rewardProblem(5, "x".repeat(151)), /150/);
  assert.match(rewardProblem(5, "", { enough: false }), /رصيدكِ/);
  assert.equal(rewardProblem(5, "أحسنتِ", { enough: true }), "");
});

test("one operation id per reward: kept through a retry, renewed only after a receipt", () => {
  assert.equal([...card.matchAll(/setKey\(randomUUID\(\)\)/g)].length, 1);
  // Renewed in show, which only a receipt reaches: its own send's, or one the store kept for this id (NC355-103).
  const done = card.slice(card.indexOf("const show ="), card.indexOf("const check ="));
  assert.match(done, /setKey\(randomUUID\(\)\)/);
  assert.equal([...card.matchAll(/\bshow\(/g)].length, 2, "called by finish(receipt) and by the receipt the store kept");
  assert.match(done, /if \(mounted\.current\) \{ pendingMoney\.ack\(slot, key\); show\(receipt, other\); \}/, "shown here: never again");
  assert.match(done, /if \(busy \|\| !landing \|\| landing === unseen \|\| landing\.key !== key\) return;\s*pendingMoney\.ack\(slot, landing\.key\);\s*\/\/ [^\n]*\n\s*if \("refused" in landing\) refuse\(landing\.refused\); else show\(landing\.receipt as \w+, landing\.other\);/);
});

test("a lost answer reads the receipt back before anything is sent again", () => {
  assert.match(card, /catch \(problem\) \{ await check\(problem\); \}/);
  assert.match(card, /supervisor\.rewardReceipt\(key\)/);
});

test("the celebration plays only on the server's receipt", () => {
  assert.match(card, /phase\.k === "done" && \(\s*<Celebration/);
  assert.equal([...card.matchAll(/setPhase\(\{ k: "done"/g)].length, 1, "set by finish(receipt) only");
});
