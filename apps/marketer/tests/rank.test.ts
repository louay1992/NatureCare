// «اللقب الحي»: the pure rules behind the living rank badge. The rank comes from the club tiers and the level points
// only; the scene rotation, the play-once decision per page visit and the upgrade detection are presentation memory
// and never decide the rank.
import assert from "node:assert/strict";
import test from "node:test";
import { adjacentSymbols, previousRank, rankA11yLabel, rankOf, rankTiers, symbolAt, type RankTier } from "../src/live/rank/rank.ts";
import { nextScene, RANK_SCENES, RANK_TIMING, sceneTitle, type SceneId } from "../src/live/rank/scenes.ts";
import { acknowledge, emptyMemory, heldRank, lastScene, markPlayed, memoryKey, newRankSession, pendingUpgrade, rankShift, readMemory, reconcile, rememberScene, scenePlays, wasHigher } from "../src/live/rank/memory.ts";
import { initialStage, stageReducer, type StageEvent, type StageState } from "../src/live/rank/stage.ts";
import { CORE, PARTS, REST, restOf, scenePose, touchPose, titlePose, upgradeFromPose, upgradeLeavePose, upgradePose, upgradeTitle, type Pose } from "../src/live/rank/poses.ts";

const defaults: RankTier[] = [
  { id: 1, title: "بداية", threshold: 0, benefits: "" },
  { id: 2, title: "متألقة", threshold: 500, benefits: "" },
  { id: 3, title: "محترفة", threshold: 1500, benefits: "أولوية في تجهيز الجوائز" },
  { id: 4, title: "سفيرة NatureCare", threshold: 3000, benefits: "" },
];
const club = (level_points: number, tiers: RankTier[] = defaults, extra: Record<string, unknown> = {}) =>
  ({ club_schema: 1, level_days: 30, level_points, tiers, ...extra });

test("the rank follows the level points over the tiers, with the symbol tied to the tier position", () => {
  const start = rankOf(club(0))!;
  assert.equal(start.tier.id, 1);
  assert.equal(start.symbol, "twig");
  assert.equal(start.next?.id, 2);
  assert.equal(start.remaining, 500);
  assert.equal(start.days, 30);
  const radiant = rankOf(club(600))!;
  assert.deepEqual([radiant.tier.title, radiant.symbol, radiant.position, radiant.next?.title, radiant.remaining], ["متألقة", "flower", 1, "محترفة", 900]);
  assert.equal(radiant.progress, 0.1);
  assert.equal(rankOf(club(1500))!.symbol, "wreath", "points equal to a threshold reach it");
  assert.equal(rankOf(club(1499))!.symbol, "flower");
  const top = rankOf(club(4200))!;
  assert.deepEqual([top.symbol, top.top, top.next, top.remaining, top.progress], ["medal", true, null, 0, 1]);
  assert.equal(rankA11yLabel(radiant), "رتبتك متألقة، عرض التفاصيل");
});

test("admin-edited titles and thresholds keep the symbol on the position, never on a title or a number", () => {
  const edited: RankTier[] = [
    { id: 4, title: "قمة", threshold: 2000, benefits: "" },
    { id: 1, title: "بذرة", threshold: 0, benefits: "" },
    { id: 3, title: "إكليل", threshold: 800, benefits: "" },
    { id: 2, title: "زهرة", threshold: 200, benefits: "" },
  ];
  assert.deepEqual(rankTiers(edited).map((t) => t.id), [1, 2, 3, 4], "sorted by threshold then id");
  assert.deepEqual([rankOf(club(250, edited))!.tier.title, rankOf(club(250, edited))!.symbol], ["زهرة", "flower"]);
  assert.equal(rankOf(club(2000, edited))!.symbol, "medal");
  // A swap of thresholds between two tiers moves the symbols with the positions.
  const swapped = edited.map((t) => (t.id === 2 ? { ...t, threshold: 800 } : t.id === 3 ? { ...t, threshold: 200 } : t));
  assert.deepEqual([rankOf(club(300, swapped))!.tier.id, rankOf(club(300, swapped))!.symbol], [3, "flower"]);
  // Fewer or more tiers: the first is always the twig and the highest of four or more is the medal.
  assert.deepEqual([0, 1, 2].map((i) => symbolAt(i, 3)), ["twig", "flower", "wreath"]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => symbolAt(i, 6)), ["twig", "flower", "flower", "wreath", "wreath", "medal"]);
  assert.equal(symbolAt(0, 1), "twig");
});

test("ties, missing and broken values are handled without inventing a rank", () => {
  const tied: RankTier[] = [{ id: 1, title: "أ", threshold: 0, benefits: "" }, { id: 3, title: "ج", threshold: 500, benefits: "" }, { id: 2, title: "ب", threshold: 500, benefits: "" }];
  assert.deepEqual(rankTiers(tied).map((t) => t.id), [1, 2, 3], "equal thresholds order by id");
  assert.equal(rankOf(club(500, tied))!.tier.id, 3, "both tied tiers are reached: the later one is the rank");
  assert.equal(rankOf(club(0, []))!, null, "no tiers: no rank at all");
  assert.equal(rankOf({ level_points: 10 }), null);
  assert.equal(rankOf(null), null);
  assert.equal(rankOf(undefined), null);
  // Missing or broken points count as zero; net points below zero (reversed after a return) keep the entry rank.
  assert.equal(rankOf({ tiers: defaults })!.tier.id, 1);
  assert.equal(rankOf(club(Number.NaN))!.tier.id, 1);
  const below = rankOf(club(-40))!;
  assert.deepEqual([below.tier.id, below.remaining, below.progress], [1, 540, 0]);
  assert.equal(rankOf(club(10, [...defaults, { id: 9, title: "؟", threshold: Number.NaN, benefits: "" }]))!.count, 4, "a tier without a number is ignored");
  assert.equal(rankOf({ ...club(10), level_days: undefined })!.days, 30, "the level window defaults to 30 days like the server");
});

test("level points stay separate from the redeemable balance, reserved and expected points", () => {
  const base = rankOf(club(1600, defaults, { available: 900, reserved: 0, expected: 0 }));
  for (const money of [{ available: 0 }, { available: 99999 }, { reserved: 1600 }, { expected: 5000 }, { debt: 300 }])
    assert.deepEqual(rankOf(club(1600, defaults, money)), base, "redeeming or reserving points never changes the rank: " + JSON.stringify(money));
  assert.equal(rankOf(club(100, defaults, { available: 5000 }))!.tier.id, 1, "a large balance is not a rank");
});

test("scene rotation never repeats the last scene and is remembered per account and rank", () => {
  for (const symbol of ["twig", "flower", "wreath", "medal"] as const) {
    assert.equal(RANK_SCENES[symbol].length, 3);
    for (const scene of RANK_SCENES[symbol]) {
      assert.ok(RANK_TIMING.scene[scene] >= 600 && RANK_TIMING.scene[scene] <= 1250, scene + " lasts 0.6–1.25 s");
      assert.ok(sceneTitle(scene).length > 2);
      const seen = new Set<SceneId>();
      for (let i = 0; i < 400; i++) {
        const next = nextScene(symbol, scene);
        assert.notEqual(next, scene, "never the same scene twice in a row");
        assert.ok(RANK_SCENES[symbol].includes(next));
        seen.add(next);
      }
      assert.equal(seen.size, 2, "both other scenes come up");
    }
    assert.ok(RANK_SCENES[symbol].includes(nextScene(symbol, null, () => 0.99)));
    assert.ok(RANK_SCENES[symbol].includes(nextScene(symbol, "orbit" as SceneId, () => 0)), "a scene of another rank is ignored");
  }
  assert.ok(RANK_TIMING.upgrade >= 1600 && RANK_TIMING.upgrade <= 2200);
  // A tap at rest: «رتبتي» opens while the touch reaction is still under way, a beat after the press, never later.
  assert.ok(RANK_TIMING.opens >= 80 && RANK_TIMING.opens <= 160 && RANK_TIMING.opens < RANK_TIMING.touch);
  let memory = emptyMemory();
  memory = rememberScene(memory, 2, "orbit");
  memory = rememberScene(memory, 3, "seal");
  assert.equal(lastScene(memory, 2), "orbit");
  assert.equal(lastScene(memory, 3), "seal");
  assert.equal(lastScene(memory, 1), null, "each rank keeps its own last scene");
  assert.notEqual(memoryKey("a1"), memoryKey("a2"), "each account keeps its own memory");
  assert.equal(lastScene(readMemory({ v: 1, ack: null, scenes: { 2: "firstLeaf" } }), 2), null, "a scene of another rank is not remembered for this one");
  assert.deepEqual(readMemory("broken"), emptyMemory());
  assert.deepEqual(readMemory({ v: 1, ack: { tier: "x" }, scenes: [] }), emptyMemory());
});

test("upgrade: the first load only records, a real upgrade plays once, a drop is quiet", () => {
  const at = (points: number) => rankOf(club(points))!;
  let memory = emptyMemory();
  // First load, even straight onto a high rank (no default ever counts): record it, no upgrade.
  assert.equal(rankShift(memory, at(1600)), "first");
  assert.equal(pendingUpgrade(memory, at(1600)), null);
  memory = acknowledge(memory, at(600));
  assert.equal(rankShift(memory, at(600)), "same");
  assert.equal(pendingUpgrade(memory, at(700)), null, "more points inside the same rank is not an upgrade");
  // A real upgrade: once.
  assert.deepEqual(pendingUpgrade(memory, at(1600)), { from: 2, fromPosition: 1, to: 3, toPosition: 2 });
  memory = acknowledge(memory, at(1600));
  assert.equal(pendingUpgrade(memory, at(1600)), null, "never repeated for the account");
  assert.equal(pendingUpgrade(acknowledge(memory, at(1600)), at(1600)), null);
  // A drop (rolling window, reversed points): quiet, with the higher rank remembered for the explanation.
  assert.equal(rankShift(memory, at(900)), "down");
  assert.equal(pendingUpgrade(memory, at(900)), null);
  memory = acknowledge(memory, at(900));
  assert.equal(wasHigher(memory, at(900)), true, "«رتبتي» can explain the drop");
  assert.equal(pendingUpgrade(memory, at(1600)), null, "climbing back to a rank already celebrated is not a new upgrade");
  memory = acknowledge(memory, at(1600));
  assert.equal(wasHigher(memory, at(1600)), false);
  assert.deepEqual(pendingUpgrade(memory, at(3100)), { from: 3, fromPosition: 2, to: 4, toPosition: 3 });
  // Jumping two ranks starts from the rank she last saw.
  assert.deepEqual(pendingUpgrade(acknowledge(emptyMemory(), at(0)), at(3000)), { from: 1, fromPosition: 0, to: 4, toPosition: 3 });
  // Stored memory survives a round trip.
  assert.deepEqual(readMemory(JSON.parse(JSON.stringify(memory))), memory);
  // What the upgrade starts from: the tier she last saw, its symbol by position, and whether the step is one symbol.
  assert.deepEqual(previousRank(at(1600), { from: 2, fromPosition: 1 }), { title: "متألقة", symbol: "flower", position: 1 });
  assert.deepEqual(previousRank(at(3000), { from: 1, fromPosition: 0 }), { title: "بداية", symbol: "twig", position: 0 });
  assert.deepEqual(previousRank(at(1600), { from: 99, fromPosition: 1 }), { title: "", symbol: "flower", position: 1 }, "a tier deleted since keeps its symbol");
  assert.equal(adjacentSymbols("twig", "flower"), true);
  assert.equal(adjacentSymbols("wreath", "medal"), true);
  assert.equal(adjacentSymbols("twig", "medal"), false, "a jump dissolves and replays the new rank's first scene");
  assert.equal(adjacentSymbols("flower", "flower"), false, "two tiers sharing a symbol (six tiers) are not a growth step");
});

test("while an upgrade waits to play, the badge keeps the rank she last saw: the new rank never shows at rest first", () => {
  const at = (points: number) => rankOf(club(points))!;
  const seen = acknowledge(emptyMemory(), at(600));
  // A refresh brings محترفة: until the upgrade plays, the badge still shows متألقة (its title, its flower).
  assert.deepEqual(heldRank(seen, at(1600)), { title: "متألقة", symbol: "flower", position: 1 });
  assert.deepEqual(heldRank(seen, at(3100)), { title: "متألقة", symbol: "flower", position: 1 }, "a jump also starts from the rank she last saw");
  // Once the upgrade has played (acknowledged), the new rank shows.
  const celebrated = acknowledge(seen, at(1600));
  assert.equal(heldRank(celebrated, at(1600)), null);
  // Nothing is held on a first load, the same rank, a drop, or a climb back to a rank already celebrated.
  assert.equal(heldRank(emptyMemory(), at(1600)), null);
  assert.equal(heldRank(seen, at(700)), null);
  assert.equal(heldRank(seen, at(0)), null);
  assert.equal(heldRank(acknowledge(celebrated, at(900)), at(1600)), null);
  // A tier removed since has no name to show: nothing is held (the upgrade still plays from its symbol).
  assert.equal(heldRank({ v: 1, ack: { tier: 99, position: 0, peak: 0, peakTier: 99 }, scenes: {} }, at(600)), null);
});

test("only the page on screen records the rank, so two pages with different snapshots never fight over it", () => {
  const at = (points: number) => rankOf(club(points))!;
  // A first load, a drop and a climb back to a rank already celebrated are recorded by the visible page only.
  const first = reconcile(emptyMemory(), at(600), true);
  assert.deepEqual([first.memory.ack?.tier, first.upgrade], [2, null]);
  const hidden = reconcile(emptyMemory(), at(600), false);
  assert.equal(hidden.memory.ack, null, "a hidden page records nothing");
  // Nothing to change: the very same memory comes back (nothing is written, nothing re-renders).
  assert.equal(reconcile(first.memory, at(700), true).memory, first.memory);
  // A real upgrade is reported (to play) but recorded only once it has been seen (acknowledge after the play).
  const up = reconcile(first.memory, at(1600), true);
  assert.deepEqual(up.upgrade, { from: 2, fromPosition: 1, to: 3, toPosition: 2 });
  assert.equal(up.memory, first.memory);
  assert.deepEqual(reconcile(first.memory, at(1600), false).upgrade, up.upgrade, "a hidden page knows an upgrade is waiting");
  // «حسابي» (hidden, an older snapshot: متألقة) and the club (on screen, fresh: بداية after a drop) settle after one write.
  let memory = acknowledge(emptyMemory(), at(600));
  const onScreen = at(0), behind = at(600);
  for (let i = 0; i < 6; i++) {
    memory = reconcile(memory, onScreen, true).memory;
    memory = reconcile(memory, behind, false).memory;
  }
  assert.equal(memory.ack?.tier, 1, "the visible page's rank stands");
  assert.equal(reconcile(memory, onScreen, true).memory, memory, "and nothing changes any more");
  assert.equal(reconcile(memory, behind, false).memory, memory);
});

const run = (events: StageEvent[], state: StageState = initialStage()) => events.reduce(stageReducer, state);
const player = (state: StageState) => state.player && { slot: state.player.slot, mode: state.player.mode };

test("the owner's rule: the full scene on the first appearance after the app opens, then settled; a tap replays it; an upgrade still plays", () => {
  const session = newRankSession();
  assert.equal(scenePlays(session, "a1", "account", "appearance"), true, "the first appearance of «حسابي» in this session plays");
  markPlayed(session, "a1", "account");
  assert.equal(scenePlays(session, "a1", "account", "appearance"), false, "every later appearance in the session shows settled");
  assert.equal(scenePlays(session, "a1", "club", "appearance"), true, "each placement has its own first appearance");
  assert.equal(scenePlays(session, "a2", "account", "appearance"), true, "and each account");
  assert.equal(scenePlays(session, "a1", "account", "tap"), true, "a tap replays the scene («رتبتي» plays it on opening)");
  assert.equal(scenePlays(session, "a1", "account", "upgrade"), true, "an upgrade plays whatever the session has seen");
  assert.equal(scenePlays(newRankSession(), "a1", "account", "appearance"), true, "a new session (the app opened again) plays again");
  // The stage: a visit whose entrance is not due stays settled at once, and a confirmed upgrade still plays there.
  let s = run([{ type: "visit", entrance: false }, { type: "ready", slot: "account", priority: 1, symbol: "flower", tier: 2 }, { type: "resolve" }]);
  assert.equal(s.player, null, "a later appearance: settled at once");
  assert.equal(s.entranceDone, true, "nothing waits for an entrance");
  s = run([{ type: "upgrade", from: 2, fromPosition: 1, to: 3, toPosition: 2 }, { type: "ready", slot: "account", priority: 1, symbol: "wreath", tier: 3 }, { type: "resolve" }], s);
  assert.deepEqual(player(s), { slot: "account", mode: "upgrade" }, "an upgrade still plays");
  s = run([{ type: "visit" }, { type: "ready", slot: "account", priority: 1, symbol: "flower", tier: 2 }, { type: "resolve" }]);
  assert.deepEqual(player(s), { slot: "account", mode: "entrance" }, "a due visit plays its entrance");
});

test("play once per real page visit: re-render, refresh, keyboard and closing the sheet never replay", () => {
  let s = run([{ type: "visit" }, { type: "ready", slot: "account", priority: 1, symbol: "flower", tier: 2 }, { type: "resolve" }]);
  assert.deepEqual(player(s), { slot: "account", mode: "entrance" });
  const token = s.player!.token;
  s = run([{ type: "finished", slot: "account", token }, { type: "resolve" }], s);
  assert.equal(s.player, null);
  for (const type of ["render", "refresh", "keyboard", "sheetClose", "foreground"] as const) {
    s = run([{ type }, { type: "resolve" }], s);
    assert.equal(s.player, null, type + " does not replay the entrance");
  }
  // The same badge mounting again inside the visit (a tab switch inside the club) stays quiet.
  s = run([{ type: "gone", slot: "account" }, { type: "ready", slot: "account", priority: 1, symbol: "flower", tier: 2 }, { type: "resolve" }], s);
  assert.equal(s.player, null);
  // Leaving the page and coming back is a new visit.
  s = run([{ type: "leave" }, { type: "resolve" }], s);
  assert.equal(s.player, null, "nothing plays on a hidden page");
  s = run([{ type: "visit" }, { type: "resolve" }], s);
  assert.deepEqual(player(s), { slot: "account", mode: "entrance" });
  assert.ok(s.player!.token > token, "a new token cancels and restarts cleanly");
});

test("a badge shown twice on one screen plays the full scene in one place only", () => {
  let s = run([
    { type: "visit" },
    { type: "ready", slot: "hero", priority: 1, symbol: "wreath", tier: 3 },
    { type: "ready", slot: "level", priority: 2, symbol: "wreath", tier: 3 },
    { type: "resolve" },
  ]);
  assert.deepEqual(player(s), { slot: "level", mode: "entrance" }, "the larger, clearer badge plays");
  s = run([{ type: "finished", slot: "level", token: s.player!.token }, { type: "resolve" }], s);
  assert.equal(s.player, null, "the other one stays quiet for the whole visit");
  // Leaving one place mid-scene does not hand the entrance to the other.
  let t = run([{ type: "visit" }, { type: "ready", slot: "hero", priority: 1, symbol: "wreath", tier: 3 }, { type: "resolve" }]);
  t = run([{ type: "ready", slot: "level", priority: 2, symbol: "wreath", tier: 3 }, { type: "resolve" }], t);
  assert.deepEqual(player(t), { slot: "hero", mode: "entrance" }, "an entrance already running is not taken over");
  t = run([{ type: "gone", slot: "hero" }, { type: "resolve" }], t);
  assert.equal(t.player, null, "a cancelled entrance is not replayed elsewhere in the same visit");
  // Nothing plays before the page is visible or a trusted rank is there.
  const u = run([{ type: "ready", slot: "hero", priority: 1, symbol: "twig", tier: 1 }, { type: "resolve" }]);
  assert.equal(u.player, null);
  assert.deepEqual(player(run([{ type: "visit" }, { type: "resolve" }], u)), { slot: "hero", mode: "entrance" });
  // A badge measuring itself again (layout, scroll back into view) changes nothing, so nothing re-renders.
  assert.equal(run([{ type: "ready", slot: "hero", priority: 1, symbol: "twig", tier: 1 }], u), u);
});

test("a confirmed upgrade plays once in the visible place, survives an interruption and never repeats", () => {
  let s = run([{ type: "visit" }, { type: "upgrade", from: 2, fromPosition: 1, to: 3, toPosition: 2 },
    { type: "ready", slot: "account", priority: 1, symbol: "wreath", tier: 3 }, { type: "resolve" }]);
  assert.deepEqual(player(s), { slot: "account", mode: "upgrade" });
  assert.deepEqual(s.player!.upgrade, { from: 2, fromPosition: 1, to: 3, toPosition: 2 });
  // The app goes to the background mid-transition: it stops, then plays again when she is back.
  s = run([{ type: "background" }, { type: "resolve" }], s);
  assert.equal(s.player, null);
  s = run([{ type: "foreground" }, { type: "resolve" }], s);
  assert.deepEqual(player(s), { slot: "account", mode: "upgrade" });
  s = run([{ type: "finished", slot: "account", token: s.player!.token }, { type: "resolve" }], s);
  assert.equal(s.upgrade, null);
  assert.equal(s.player, null, "the upgrade replaces the entrance of this visit");
  s = run([{ type: "leave" }, { type: "visit" }, { type: "resolve" }], s);
  assert.deepEqual(player(s), { slot: "account", mode: "entrance" }, "the next visit greets with an ordinary scene");
  // An upgrade confirmed after the entrance already played (a refresh mid-visit) still plays.
  let r = run([{ type: "visit" }, { type: "ready", slot: "level", priority: 2, symbol: "flower", tier: 2 }, { type: "resolve" }]);
  r = run([{ type: "finished", slot: "level", token: r.player!.token }, { type: "upgrade", from: 2, fromPosition: 1, to: 3, toPosition: 2 }, { type: "resolve" }], r);
  assert.equal(r.player, null, "the place was seen with the old rank: it measures itself again first");
  r = run([{ type: "ready", slot: "level", priority: 2, symbol: "wreath", tier: 3 }, { type: "resolve" }], r);
  assert.deepEqual(player(r), { slot: "level", mode: "upgrade" });
  // The rank falls back before the upgrade was seen: there is nothing to celebrate any more.
  const fallen = run([{ type: "noUpgrade" }, { type: "resolve" }], r);
  assert.deepEqual([fallen.upgrade, fallen.player], [null, null]);
  // A stale finish (an older token) never clears the current play.
  const current = r.player!.token;
  r = run([{ type: "finished", slot: "level", token: current - 1 }], r);
  assert.equal(r.player!.token, current);
});

test("an upgrade waits until the badge is seen with the new rank, so it never plays off screen", () => {
  // «حسابي»: the badge was seen at the top, then she scrolled to the refresh row at the foot of the page.
  let s = run([{ type: "visit" }, { type: "ready", slot: "account", priority: 1, symbol: "flower", tier: 2 }, { type: "resolve" }]);
  s = run([{ type: "finished", slot: "account", token: s.player!.token }], s);
  // The refresh confirms the upgrade before the badge has measured itself again: the old sighting does not count.
  s = run([{ type: "upgrade", from: 2, fromPosition: 1, to: 3, toPosition: 2 }, { type: "resolve" }], s);
  assert.equal(s.player, null, "nothing plays on a sighting of the old rank");
  s = run([{ type: "gone", slot: "account" }, { type: "resolve" }], s);
  assert.equal(s.player, null, "off screen it keeps waiting");
  assert.ok(s.upgrade, "still pending");
  // Scrolled back into view with the new rank: it plays once there.
  s = run([{ type: "ready", slot: "account", priority: 1, symbol: "wreath", tier: 3 }, { type: "resolve" }], s);
  assert.deepEqual(player(s), { slot: "account", mode: "upgrade" });
  // Two places: only one seen with the new rank can play it, even if the other one is larger.
  let t = run([{ type: "visit" }, { type: "ready", slot: "level", priority: 2, symbol: "flower", tier: 2 },
    { type: "ready", slot: "hero", priority: 1, symbol: "wreath", tier: 3 }, { type: "upgrade", from: 2, fromPosition: 1, to: 3, toPosition: 2 }, { type: "resolve" }]);
  assert.deepEqual(player(t), { slot: "hero", mode: "upgrade" });
  t = run([{ type: "ready", slot: "level", priority: 2, symbol: "wreath", tier: 3 }, { type: "resolve" }], t);
  assert.deepEqual(player(t), { slot: "hero", mode: "upgrade" }, "an upgrade already playing is not taken over");
});

const close = (a: Pose, b: Pose, label: string) => {
  for (const k of ["o", "x", "y", "s", "r", "d"] as const) assert.ok(Math.abs(a[k] - b[k]) < 1e-6, `${label}: ${k} ${a[k]} ≠ ${b[k]}`);
};
const finite = (q: Pose, label: string) => { for (const v of Object.values(q)) assert.ok(Number.isFinite(v), label + " is finite"); };

test("no scene starts from an empty disc: the ring and the core are there at rest, only the motif moves", () => {
  for (const symbol of ["twig", "flower", "wreath", "medal"] as const) {
    const core: readonly string[] = CORE[symbol];
    for (const scene of RANK_SCENES[symbol]) for (const part of PARTS[symbol]) {
      if (core.includes(part)) {
        close(scenePose(symbol, scene, part, 0), REST, `${scene}: ${part} at rest on the first frame`);
        for (let p = 0; p <= 1.0001; p += 0.05) {
          const q = scenePose(symbol, scene, part, p);
          // The medal's emblem is always whole but may beat (its scenes start with it); the rest of the core never moves.
          if (part === "logo") assert.equal(q.o, 1, `${scene}: the emblem is always there`);
          else close(q, REST, `${scene}: ${part} stays at rest`);
        }
      }
      // The motif starts from nothing in every scene of the symbol, so the badge can wait on the core alone.
      else assert.equal(scenePose(symbol, scene, part, 0).o, 0, `${scene}: ${part} starts from nothing`);
    }
    // An upgrade never shows the new symbol over the old one on its first frame (a jump included).
    for (const part of PARTS[symbol]) for (const adjacent of [true, false])
      if (part !== "whole") assert.equal(upgradePose(symbol, part, 0, adjacent).o, 0, `upgrade to ${symbol}: ${part} hidden at the start`);
  }
});

test("the medal's emblem arrives with its gold rim: the rim's dark fill never shows on its own", () => {
  const check = (pose: (part: string, t: number) => Pose, label: string) => {
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const rim = pose("rim", t), logo = pose("logo", t);
      assert.ok(logo.o >= rim.o - 1e-9, `${label}@${t.toFixed(2)}: emblem ${logo.o} under rim ${rim.o}`);
      assert.ok(logo.s >= rim.s - 1e-9, `${label}@${t.toFixed(2)}: emblem smaller than its rim`);
    }
  };
  check((part, u) => upgradePose("medal", part, u, true), "wreath → medal");
  check((part, u) => upgradePose("medal", part, u, false), "jump to medal");
  for (const scene of RANK_SCENES.medal) check((part, p) => scenePose("medal", scene, part, p), scene);
});

test("each rank moves in its own way: the tempo and the easing tell the twig, the flower, the wreath and the medal apart", () => {
  const ms = (symbol: keyof typeof RANK_SCENES) => RANK_SCENES[symbol].map((scene) => RANK_TIMING.scene[scene]);
  for (const d of ms("twig")) assert.ok(d >= 620 && d <= 780, `the twig is light and quick (≈0.7 s): ${d}`);
  for (const d of ms("flower")) assert.ok(d >= 840 && d <= 960, `the flower is soft (≈0.9 s): ${d}`);
  for (const d of ms("wreath")) assert.ok(d >= 950 && d <= 1080, `the wreath keeps a measured beat: ${d}`);
  for (const d of ms("medal")) assert.ok(d >= 1080 && d <= 1200, `the medal is slow and weighty (≈1.1 s): ${d}`);
  assert.ok(Math.max(...ms("twig")) < Math.min(...ms("flower")) && Math.max(...ms("flower")) < Math.min(...ms("wreath"))
    && Math.max(...ms("wreath")) < Math.min(...ms("medal")), "each rank moves more slowly than the one below it");

  const N = 1000;
  const track = (symbol: keyof typeof RANK_SCENES, scene: SceneId, part: string) => Array.from({ length: N + 1 }, (_, i) => scenePose(symbol, scene, part, i / N));
  const start = (q: Pose[]) => q.findIndex((x) => x.o > 0.01) / N;
  /** Never passes its rest value on the way there: no overshoot, no bounce. */
  const settles = (q: Pose[], label: string) => {
    for (const k of ["x", "y", "r", "s"] as const) {
      const rest = k === "s" ? 1 : 0, sign = Math.sign(q[0][k] - rest);
      for (const x of q) assert.ok(sign === 0 ? Math.abs(x[k] - rest) < 1e-9 : Math.sign(x[k] - rest) !== -sign || Math.abs(x[k] - rest) < 1e-9, `${label}: ${k} overshoots`);
    }
  };
  // The twig: always upward, the two leaves never in step, a gentle overshoot on the leaves.
  for (const scene of RANK_SCENES.twig) {
    for (const part of PARTS.twig) {
      const q = track("twig", scene, part);
      for (let i = 1; i <= N; i++) if (q[i].o > 0.01 && q[i - 1].o > 0.01) assert.ok(q[i].y <= q[i - 1].y + 1e-9, `${scene}: ${part} never moves down`);
    }
    const leaves = ["leafR", "leafL"].map((part) => track("twig", scene, part));
    assert.notEqual(start(leaves[0]), start(leaves[1]), `${scene}: the leaves are not in step`);
    assert.ok(start(leaves[0]) < start(leaves[1]), `${scene}: the right leaf leads (Arabic reading order)`);
    const over = leaves.some((q) => {
      const s = Math.max(...q.map((x) => x.s)), first = Math.sign(q[0].r), past = Math.max(0, ...q.map((x) => -first * x.r));
      return (s > 1.01 && s <= 1.08) || (past > 0.3 && past <= 6);
    });
    assert.ok(over, `${scene}: the leaves overshoot gently`);
  }
  // The flower: always radial (petals grow from the heart and turn about it, never travel), soft, never past rest.
  for (const scene of RANK_SCENES.flower) for (const part of ["p0", "p1", "p2", "p3", "p4"]) {
    const q = track("flower", scene, part);
    for (const x of q) assert.ok(x.x === 0 && x.y === 0 && x.s <= 1 + 1e-9, `${scene}: ${part} opens from the heart`);
    assert.ok(Math.min(...q.map((x) => x.s)) < 0.8, `${scene}: ${part} grows from the heart`);
  }
  // The wreath: always symmetric (the leaves of both halves share their poses, so nothing may push them sideways or
  // turn them), metronomic (the leaf pairs keep one even beat) and never past rest.
  for (const scene of RANK_SCENES.wreath) {
    for (const part of PARTS.wreath) {
      const q = track("wreath", scene, part);
      settles(q, `${scene}/${part}`);
      if (["l0", "l1", "l2", "l3", "l4", "crest"].includes(part)) for (const x of q) assert.ok(x.x === 0 && x.r === 0, `${scene}: ${part} stays symmetric`);
    }
    const beats = ["l0", "l1", "l2", "l3", "l4"].map((part) => start(track("wreath", scene, part)));
    for (let k = 2; k < 5; k++) assert.ok(Math.abs(beats[k] - beats[k - 1] - (beats[1] - beats[0])) < 0.003, `${scene}: an even beat (${beats.join(", ")})`);
  }
  // The medal: the emblem moves first, the laurel and the ribbons settle without a bounce, and the light always runs
  // once round the rim.
  for (const scene of RANK_SCENES.medal) {
    const logo = track("medal", scene, "logo");
    const beat = logo.findIndex((x) => Math.abs(x.s - 1) > 1e-3 || Math.abs(x.r) > 1e-3) / N;
    const laurel = Math.min(...["segUR", "segLR", "segUL", "segLL", "ribbon"].map((part) => start(track("medal", scene, part))));
    assert.ok(beat >= 0 && beat < laurel, `${scene}: the emblem moves first (${beat} before ${laurel})`);
    for (const part of ["segUR", "segLR", "segUL", "segLL", "ribbon"]) settles(track("medal", scene, part), `${scene}/${part}`);
    const light = track("medal", scene, "rimLight");
    assert.ok(Math.max(...light.map((x) => x.o)) > 0.5, `${scene}: the light runs round the rim`);
    const lit = light.filter((x) => x.o > 0.01);
    assert.ok(lit[0].d < 0.1 && lit[lit.length - 1].d > 0.9, `${scene}: the light goes all the way round`);
  }
});

test("every scene, touch and upgrade settles on the same complete badge at rest", () => {
  for (const symbol of ["twig", "flower", "wreath", "medal"] as const) {
    for (const scene of RANK_SCENES[symbol]) {
      let moved = 0;
      for (const part of PARTS[symbol]) {
        close(scenePose(symbol, scene, part, 1), restOf(part), `${scene}/${part} at rest`);
        for (let p = 0; p <= 1.0001; p += 0.05) finite(scenePose(symbol, scene, part, p), `${scene}/${part}@${p}`);
        const start = scenePose(symbol, scene, part, 0), rest = restOf(part);
        if (["o", "x", "y", "s", "r", "d"].some((k) => Math.abs(start[k as keyof Pose] - rest[k as keyof Pose]) > 1e-3)) moved++;
      }
      assert.ok(moved >= 2, scene + " moves at least two parts");
      const title = (p: number) => titlePose(symbol, scene, p);
      close({ ...REST, ...title(1) }, { ...REST, d: 1 }, scene + " title readable at rest");
      assert.ok(title(0).o < 1 || title(0).d < 1, scene + " reveals its title");
    }
    for (const part of PARTS[symbol]) {
      close(touchPose(symbol, part, 0), REST, `${symbol}/${part} touch at rest`);
      close(upgradePose(symbol, part, 1, true), restOf(part), `upgrade to ${symbol}/${part}`);
      close(upgradePose(symbol, part, 1, false), restOf(part), `jump to ${symbol}/${part}`);
      for (let u = 0; u <= 1.0001; u += 0.05) finite(upgradePose(symbol, part, u, true), `upgrade ${symbol}/${part}@${u}`);
    }
  }
  for (const adjacent of [true, false]) {
    assert.equal(upgradeFromPose(1, adjacent).o, 0, "the previous symbol is gone at the end");
    assert.equal(upgradeFromPose(0, adjacent).o, 1, "and complete at the start");
  }
  // One growth step transforms the old symbol part by part (the twig's bud becomes the flower's heart, the flower draws in
  // to become the wreath's centre, the wreath widens round the medal): complete at the start, gone before the new name
  // has fully taken over, and every part moves on its own way out.
  for (const [from, to] of [["twig", "flower"], ["flower", "wreath"], ["wreath", "medal"]] as const) {
    let moving = 0;
    for (const part of PARTS[from]) {
      close(upgradeLeavePose(from, to, part, 0), restOf(part), `${from}→${to}: ${part} complete at the start`);
      assert.equal(upgradeLeavePose(from, to, part, 1).o, 0, `${from}→${to}: ${part} gone at the end`);
      assert.equal(upgradeLeavePose(from, to, part, 0.6).o, 0, `${from}→${to}: ${part} gone before the new name has taken over`);
      for (let u = 0; u <= 1.0001; u += 0.05) finite(upgradeLeavePose(from, to, part, u), `${from}→${to} ${part}@${u}`);
      const mid = upgradeLeavePose(from, to, part, 0.25);
      if (Math.abs(mid.x) + Math.abs(mid.y) + Math.abs(mid.r) + Math.abs(mid.s - 1) > 0.05) moving++;
    }
    assert.ok(moving >= 3, `${from}→${to}: the old symbol transforms (${moving} parts move), it does not just fade`);
  }
  for (const calm of [false, true]) {
    const t = (u: number) => upgradeTitle(u, calm), how = calm ? "reduced motion" : "motion";
    assert.deepEqual([t(0).before, t(0).after, t(0).cover, t(1).before, t(1).after, t(1).line, t(1).cover], [1, 0, 0, 0, 1, 0, 0], `${how}: the name crosses over and the line goes out`);
    assert.ok(Math.max(...[0.6, 0.7, 0.8].map((u) => t(u).line)) > 0.9, `${how}: «وصلتِ إلى …» is fully readable mid-transition`);
    for (let i = 0; i <= 1000; i++) {
      const { before, after, line, cover } = t(i / 1000);
      assert.ok(Math.min(before, after) < 0.15, `${how}: the old and the new name never show over each other (u ${i / 1000}: ${before}, ${after})`);
      // The line under the badge (the caption, the team) is fully gone whenever any of «وصلتِ إلى …» shows, and comes
      // back only once the line has gone: two lines never share the place.
      if (line > 0) assert.equal(cover, 1, `${how}: the line under the badge is gone while «وصلتِ إلى …» shows (u ${i / 1000})`);
    }
  }
});
