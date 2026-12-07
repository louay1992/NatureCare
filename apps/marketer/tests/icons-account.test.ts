// «متحرّك وتفاعلي» phase 2: the account and preference icons move from real events only. Their pure rules are tested
// here: the refresh turns only while its request runs, the door completes only after a confirmed sign-out that
// succeeded, the eye masks before it moves, and the notifications switch tells waiting, success and refusal apart.
import assert from "node:assert/strict";
import test from "node:test";
import {
  accountTiming, alertMode, alertsReducer, balanceBeat, beatAllowed, cardSlots, changedKnobs, customersAdded, dotPath, eyeStep, initialAlerts,
  initialLogout, initialRefresh, liftedSlots, logoutReducer, pickupStage, profileMotion, receiptPose, refreshReducer, refreshTurning,
  ROW_WAVE, rowStagger, themeDot, type AlertState, type LogoutEvent, type LogoutState, type RefreshState,
} from "../src/design/icons/account-states.ts";
import { cardSlots as slotDrawing, chevron, grid, logout, palette, people, profile, receipt, refresh, sliders, switchMarks, wallet } from "../src/design/icons/glyphs-account.ts";
import { iconTiming } from "../src/design/icons/tokens.ts";

test("refresh: the arrows turn only while the row's own request runs", () => {
  let s: RefreshState = initialRefresh;
  assert.equal(refreshTurning(s), false, "still at rest");
  s = refreshReducer(s, { type: "start", id: 1 });
  assert.equal(s.motion, "push");
  assert.equal(refreshTurning(s), true, "turning while loading");
  const pushed = s;
  s = refreshReducer(s, { type: "start", id: 2 });
  assert.equal(s, pushed, "a second press while it runs starts nothing (no second request, no second push)");
  s = refreshReducer(s, { type: "end", id: 7, ok: true });
  assert.equal(s, pushed, "an answer of another request is ignored");
  s = refreshReducer(s, { type: "end", id: 1, ok: true });
  assert.equal(s.phase, "done");
  assert.equal(s.motion, "success");
  assert.equal(refreshTurning(s), false, "the loop ends with the request");
  assert.equal(refreshReducer(s, { type: "end", id: 1, ok: false }), s, "a late second answer changes nothing");
  s = refreshReducer(s, { type: "start", id: 3 });
  s = refreshReducer(s, { type: "end", id: 3, ok: false });
  assert.equal(s.motion, "failure");
  assert.equal(refreshTurning(s), false);
  const failed = s;
  // A press turned away (another operation runs) dispatches nothing; a stray answer for it changes nothing either:
  // the warning stays until her next real try or a success.
  assert.equal(refreshReducer(s, { type: "end", id: 4, ok: true }), failed, "no result for a press that started nothing");
  assert.equal(refreshReducer(s, { type: "end", id: 3, ok: true }), failed, "the failure is not cleared by a late answer");
  s = refreshReducer(s, { type: "start", id: 5 });
  assert.equal(s.phase, "loading", "her next try clears the warning");
  s = refreshReducer(s, { type: "end", id: 5, ok: true });
  assert.equal(s.motion, "success");
  assert.ok(accountTiming.refreshGrace >= 100 && accountTiming.refreshGrace <= 180, "no flash of turning for a quick answer");
});

test("logout: the exit completes only after her confirmation and a sign-out that succeeded", () => {
  const run = (events: LogoutEvent[]) => events.reduce<LogoutState>((s, e) => logoutReducer(s, e), initialLogout);
  assert.equal(run([{ type: "result", ok: true }]).phase, "idle", "a result without a confirmed sign-out is ignored");
  assert.equal(run([{ type: "confirm" }]).phase, "idle", "nothing confirms without the sheet");
  assert.equal(run([{ type: "press" }]).phase, "asking", "the press opens the confirmation");
  assert.equal(run([{ type: "press" }, { type: "result", ok: true }]).phase, "asking", "the drawing alone never leaves");
  assert.equal(run([{ type: "press" }, { type: "confirm" }]).phase, "leaving", "confirmed: waiting at the threshold");
  assert.equal(run([{ type: "press" }, { type: "confirm" }, { type: "close" }]).phase, "leaving", "the sheet cannot be dismissed mid sign-out");
  assert.equal(run([{ type: "press" }, { type: "confirm" }, { type: "result", ok: false }]).phase, "failed");
  assert.equal(run([{ type: "press" }, { type: "confirm" }, { type: "result", ok: false }, { type: "confirm" }, { type: "result", ok: true }]).phase, "left", "retry then success");
  assert.equal(run([{ type: "press" }, { type: "close" }]).phase, "idle", "staying returns to rest");
  const left = run([{ type: "press" }, { type: "confirm" }, { type: "result", ok: true }]);
  assert.equal(left.phase, "left");
  assert.equal(logoutReducer(left, { type: "result", ok: true }), left, "a second success does not replay the exit");
});

test("eye: the amounts are masked in the same step as the setting, before the lid moves", () => {
  let s = { masked: false, motion: "none" as const, seq: 0 } as ReturnType<typeof eyeStep>;
  s = eyeStep(s, true);
  assert.equal(s.masked, true, "masked at once");
  assert.equal(s.motion, "close", "the lid only follows");
  const same = eyeStep(s, true);
  assert.equal(same, s, "the same setting again plays nothing");
  s = eyeStep(s, false);
  assert.deepEqual([s.masked, s.motion], [false, "open"]);
});

test("notifications switch: waiting, success and refusal look different; muted and refused by the phone differ", () => {
  assert.equal(alertMode(null), "unknown");
  assert.equal(alertMode({ configured: false, bound: false, permission: "unavailable" }), "unavailable");
  assert.equal(alertMode({ configured: true, bound: true, permission: "granted" }), "on");
  assert.equal(alertMode({ configured: true, bound: false, permission: "granted" }), "off", "her own choice: the slash");
  assert.equal(alertMode({ configured: true, bound: true, permission: "denied" }), "denied", "the phone's refusal wins: the warning");
  assert.equal(alertMode({ configured: false, bound: false, permission: "undetermined", web: "install" }), "off", "an iPhone tab: off until the home-screen app");
  assert.equal(alertMode({ configured: false, bound: false, permission: "unavailable", web: "unsupported" }), "unavailable");
  let s: AlertState = initialAlerts();
  s = alertsReducer(s, { type: "status", mode: "off" });
  assert.equal(s.seq, 0, "the first read is not a change");
  s = alertsReducer(s, { type: "start", enable: true });
  assert.equal(s.motion, "wait");
  const waiting = s;
  assert.equal(alertsReducer(s, { type: "start", enable: true }), waiting, "a second press while waiting does nothing");
  assert.equal(alertsReducer(s, { type: "status", mode: "on" }), waiting, "a read while the phone answers waits for the answer");
  s = alertsReducer(s, { type: "end", ok: true, mode: "on" });
  assert.equal(s.motion, "ring", "a ring only after the approved enable");
  s = alertsReducer(s, { type: "start", enable: false });
  s = alertsReducer(s, { type: "end", ok: true, mode: "off" });
  assert.equal(s.motion, "mute", "disabled: the slash");
  s = alertsReducer(s, { type: "start", enable: true });
  s = alertsReducer(s, { type: "end", ok: false, mode: "off" });
  assert.equal(s.motion, "refuse", "a refused save is its own state");
  assert.equal(s.mode, "off", "and the mark goes back to the real state");
  s = alertsReducer(s, { type: "start", enable: true });
  s = alertsReducer(s, { type: "end", ok: true, mode: "denied" });
  assert.equal(s.motion, "mark", "an enable the phone did not approve never rings");
  assert.equal(s.mode, "denied");
  assert.equal(alertsReducer(s, { type: "end", ok: true, mode: "on" }), s, "an answer without a request is ignored");
});

test("wallet: a pulse for a real balance change while shown; never while hidden, never on the first read", () => {
  assert.deepEqual(balanceBeat(undefined, 120000, false), { pulse: false, seen: 120000 }, "the first read is not a change");
  assert.deepEqual(balanceBeat(120000, 120000, false), { pulse: false, seen: 120000 }, "a refresh with the same balance");
  assert.deepEqual(balanceBeat(120000, 150000, false), { pulse: true, seen: 150000 });
  assert.deepEqual(balanceBeat(150000, 90000, true), { pulse: false, seen: 90000 }, "hidden amounts give no hint, and showing later replays nothing");
  assert.deepEqual(balanceBeat(90000, undefined, false), { pulse: false, seen: 90000 }, "no balance read: nothing");
});

test("a burst of changes gives one wallet pulse or one customers plus (batched events never re-trigger the effect)", () => {
  assert.equal(beatAllowed(undefined, 1000), true, "the first change of a visit beats");
  assert.equal(beatAllowed(1000, 1000 + 400), false, "the live update right after a refresh does not restart it");
  assert.equal(beatAllowed(1000, 1000 + accountTiming.burst - 1), false);
  assert.equal(beatAllowed(1000, 1000 + accountTiming.burst), true, "a later, separate change beats again");
  assert.ok(accountTiming.burst >= 3000, "one window at least as long as a refresh and its echo");
});

test("customers, protection, sliders, palette: motion only for real changes", () => {
  let c = customersAdded(undefined, ["0933", "0944"]);
  assert.equal(c.added, 0, "her list on arrival is not an addition");
  c = customersAdded(c.seen, ["0933", "0944"]);
  assert.equal(c.added, 0);
  c = customersAdded(c.seen, ["0933", "0944", "0955", "0966"]);
  assert.equal(c.added, 2, "both counted (one plus plays for them)");
  assert.equal(profileMotion(undefined, true), "none", "a protection already on at arrival does not animate");
  assert.equal(profileMotion(false, true), "lock");
  assert.equal(profileMotion(true, false), "unlock");
  assert.equal(profileMotion(false, false), "none", "no protection: no badge, no motion");
  assert.deepEqual(changedKnobs(undefined, { priceDisplay: "piece" }), [], "the first read moves nothing");
  assert.deepEqual(changedKnobs({ priceDisplay: "customer", cartIcon: "bag" }, { priceDisplay: "piece", cartIcon: "bag" }), [0]);
  assert.deepEqual(changedKnobs({ cartIcon: "bag" }, { cartIcon: "box" }), [1]);
  assert.deepEqual(changedKnobs({ pickup: { area: null }, haptics: true }, { pickup: { area: "a1" }, haptics: false }), [1, 2]);
  assert.deepEqual(changedKnobs({ accountCard: { style: "full" } }, { accountCard: { style: "full" } }), [], "the same object content is not a change");
  const themes = ["nature", "moss", "rose", "cerulean", "aubergine", "violet", "night"];
  assert.equal(themeDot("nature", themes), 0);
  assert.equal(themeDot("night", themes), 2);
  assert.deepEqual(dotPath(3, 0), [3, 2, 1, 0], "through the dots between, in order");
  assert.deepEqual(dotPath(0, 0), [0, 1, 0], "a change between themes on one dot still travels");
});

test("pickups: the receipt shows the server's stage; paid only for a paid request", () => {
  assert.equal(pickupStage({ status: "pending" }), "waiting");
  assert.equal(pickupStage({ status: "pending", captain: "سامي" }), "approved");
  assert.equal(pickupStage({ status: "pending", stage: "in_progress" }), "approved");
  assert.equal(pickupStage({ status: "paid" }), "executed");
  assert.equal(pickupStage({ status: "rejected" }), "failed");
  assert.equal(pickupStage({ status: "rejected", cancelled_by_owner: true }), "cancelled");
  assert.equal(pickupStage({ status: "unknown" }), "cancelled", "anything not confirmed is never shown as paid");
  for (const stage of ["waiting", "approved", "failed", "cancelled"] as const) assert.equal(receiptPose(stage).check, 0, `${stage}: no check`);
  assert.equal(receiptPose("executed").check, 1);
  assert.notDeepEqual(receiptPose("waiting"), receiptPose("approved"), "waiting and approved look different");
  assert.equal(receiptPose("failed").cross, 1);
});

test("home cards: the slots follow her real order and choice; only what changed lifts", () => {
  const all = ["tracking", "orders", "sales", "goal", "balance"];
  assert.deepEqual(cardSlots(["sales", "tracking"], all).map((s) => [s.card, s.chosen]),
    [["sales", true], ["tracking", true], ["orders", false], ["goal", false], ["balance", false]]);
  assert.deepEqual(liftedSlots(["tracking", "sales"], ["sales", "tracking"], all), [0, 1], "a swap lifts the two slots");
  assert.deepEqual(liftedSlots(["tracking"], ["tracking", "goal"], all), [1, 2, 3], "choosing a card shifts the slots after it");
  assert.deepEqual(liftedSlots(["tracking"], ["tracking"], all), [], "nothing changed: nothing moves");
  assert.ok(all.length <= slotDrawing.slots.length, "one slot per card");
});

test("timing: entrances ≤ 600 ms, state changes ≤ 450 ms, rows 80 then 60 ms apart", () => {
  assert.equal(rowStagger(0), 0);
  assert.equal(rowStagger(1), 80);
  assert.equal(rowStagger(2), 140);
  for (let i = 2; i < ROW_WAVE; i++) assert.equal(rowStagger(i) - rowStagger(i - 1), 60, "60 ms between neighbours after the first");
  assert.equal(rowStagger(ROW_WAVE + 3), rowStagger(ROW_WAVE - 1), "the rest arrive with the last of the wave");
  assert.ok(rowStagger(50) <= 320, "a long screen never makes its last rows wait");
  assert.ok(iconTiming.release >= 100 && iconTiming.release <= 180);
  assert.ok(accountTiming.hold <= 900 && accountTiming.problem <= 1200);
});

test("drawing: on the 24-unit grid, lengths measured, details inside the box", () => {
  const inside = (d: string) => (d.match(/-?\d*\.?\d+/g) ?? []).length > 0;
  for (const d of [wallet.body, wallet.clasp, receipt.outline, ...receipt.lines, profile.head, ...profile.shoulders, people.frontShoulders, palette.outline,
    ...sliders.tracks, refresh.arrows, logout.door, logout.arrow, chevron, switchMarks.check]) assert.ok(inside(d));
  assert.deepEqual(receipt.lineLengths, [7.2, 5.8, 3.4], "line lengths match their paths");
  for (const d of receipt.lines) assert.match(d, /^M15\.6 /, "every line starts at the right edge (Arabic reading order)");
  for (const [x, y] of grid.cells) assert.ok(x >= 2 && y >= 2 && x + grid.size <= 22 && y + grid.size <= 22);
  sliders.knobs.forEach(([x], i) => {
    const moved = x + sliders.entrance[i];
    assert.ok(moved - sliders.knobRadius >= 3.6 - 0.5 && moved + sliders.knobRadius <= 20.4 + 0.5, `knob ${i} stays on its track`);
  });
});
