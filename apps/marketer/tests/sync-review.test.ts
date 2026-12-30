// Adversarial review of the event sync (19 December 2026) against the owner's six decisions: the timers left in paths the
// first pass did not touch, the full catalogue read after actions that are none of the owner's catalogue events, the
// availability banner showing most of the time, the outbox retrying every 15 s with no backoff, a notification moving
// every lane, offer boundaries landing on every open app in the same second, Android's own validation alone declaring the
// connection lost, and a cursor nobody reads.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import * as sync from "../src/live/workspaceSync.ts";
import { syncDelay } from "../../../packages/naturecare-ui/src/syncScheduler.ts";
import { connectionChange, createConnectionWatch, readingOnline } from "../src/live/connectionState.ts";
import { PRICES_WAIT_AFTER_RETURN, priceCheckMessage } from "../src/live/storefront/priceCheck.ts";
import { labelLifetime, labelNoticeAfter, labelsLookStale } from "../src/live/storefront/availabilityRefresh.ts";

const MIN = 60_000;
const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const shared = (path: string) => readFileSync(new URL("../../../packages/naturecare-ui/src/" + path, import.meta.url), "utf8");
const { SYNC_INTERVAL, OUTBOX_RETRY, OFFER_BOUNDARY_SPREAD, offerBoundaryDelay, syncLaneMove, lanesAfterSync, initialLanes, afterWorkspaceRead } = sync;

test("«طلباتي»: the customer replies follow the orders lane, with no 15 s timer and no read on every short return", () => {
  // The shared hook keeps its timer for the captain app (which still asks for it), and takes it off on request.
  const hook = shared("useOrderConfirmation.ts");
  assert.match(hook, /every = 15000/, "the captain's default stays");
  assert.match(hook, /if \(every\) timer = setInterval\(refresh, every\)/);
  assert.match(hook, /if \(resume\)/, "the read on every return to the app can be turned off");
  const express = read("live/storefront/Express.tsx");
  assert.match(express, /useOrderReplies\(owner, updatedAt, loadReplies, \{ every: null, resume: false \}\)/);
  // `updatedAt` is the orders lane: every sync and every order notification move it.
  assert.match(read("live/Shell.tsx"), /onRefresh=\{\(\) => void run\(refresh\)\} updatedAt=\{lanes\.ordersAt\}/);
});

test("the availability banner says «قد يكون التوفّر تغيّر» only past a whole backed-off cycle, not 120 s after a read", () => {
  // The labels are read again with the syncs (every 15 minutes ±20%, 30 ±20% after a failure): a banner after 120 s
  // stood on «المنتجات», the product and the cart about 13 minutes out of every 15.
  assert.equal(labelLifetime, 120_000, "the re-read threshold is unchanged");
  assert.ok(labelNoticeAfter >= SYNC_INTERVAL.max * (1 + SYNC_INTERVAL.jitter), "longer than the longest cycle");
  assert.equal(labelNoticeAfter, 36 * MIN);
  assert.equal(labelsLookStale(0, 10 * MIN), true, "never read");
  assert.equal(labelsLookStale(10 * MIN, 10 * MIN + 18 * MIN), false, "a cycle later: no banner");
  assert.equal(labelsLookStale(10 * MIN, 10 * MIN + labelNoticeAfter - 1), false);
  assert.equal(labelsLookStale(10 * MIN, 10 * MIN + labelNoticeAfter), true);
  const notice = read("live/storefront/AvailabilityNotice.tsx");
  assert.match(notice, /labelsLookStale\(status\.at, now\)/);
  assert.ok(!notice.includes("labelLifetime"), "the banner no longer uses the re-read threshold");
});

test("only first entry, pull to refresh, «إعادة المحاولة», an offer boundary and a role change read the catalogue", () => {
  const shell = read("live/Shell.tsx");
  // A change she made (a follow-up, a pricing decision, her settings, Plus, an award, ads, an order's changes, a missing
  // order) is a light sync: her session, profile, first page of orders and every lane, never the 8.5 MB catalogue.
  assert.ok(!/void refresh\(\)\.catch/.test(shell), "no full refresh after an action");
  assert.ok(!/onChanged=\{refresh\}|refresh=\{refresh\}/.test(shell), "no screen is handed the full refresh");
  assert.match(shell, /async function resolveFollowup[\s\S]{0,300}void syncLight\(\{ order: task\.order_id \}\)\.catch/);
  assert.match(shell, /function finishedPricing[\s\S]{0,500}void syncLight\(\{ order \}\)\.catch/);
  assert.match(shell, /<OrderChangesCard [^>]*onChanged=\{\(\) => syncLight\(\{ order: order\.id, background: false \}\)\}/);
  assert.match(shell, /<OrderMissing key=\{top\.id\} refresh=\{\(\) => syncLight\(\{ order: top\.id, background: false \}\)\}/);
  for (const screen of ["AccountSettings", "ProgrammeScreen", "AdsRootEntry", "MonthlyActivityRoute"]) {
    const tag = shell.slice(shell.indexOf("<" + screen + " "), shell.indexOf("<" + screen + " ") + 1500);
    assert.ok(/void syncLight\(\)\.catch/.test(tag), screen + " syncs lightly after a change");
  }
  // The full refresh stays where it is the owner's event: pull to refresh and «إعادة المحاولة».
  assert.match(shell, /onRefresh=\{\(\) => void run\(refresh\)\}/);
  assert.match(shell, /const retry = useStableCallback\(\(\) => void run\(refresh\)\)/);
  // The leaders' shop (App.tsx) after an ad change: light, as in the shell.
  const app = read("live/App.tsx");
  assert.match(app, /onAdsChanged=\{\(\) => \{ void reload\(\{ keepSnapshot: true, background: true, light: true \}\)\.catch\(\(\) => undefined\); \}\}/);
});

test("a notification moves its own lanes only, not every side panel", () => {
  // An order notification: her orders (and the orders' side reads) and the notices. It moved all four lanes (about 14 calls).
  assert.deepEqual(syncLaneMove({ light: true, only: true, lanes: [] }), { kind: "lanes", lanes: ["orders", "notices"] });
  assert.deepEqual(syncLaneMove({ light: true, only: true, lanes: ["wallet"] }), { kind: "lanes", lanes: ["orders", "notices", "wallet"] });
  // Every other sync (an event, the safety cycle, a change she made, pull to refresh) still moves every lane.
  assert.deepEqual(syncLaneMove({ light: true }), { kind: "light", lanes: undefined });
  assert.deepEqual(syncLaneMove({ light: false }), { kind: "full", lanes: undefined });
  const start = initialLanes(0);
  assert.deepEqual(lanesAfterSync(start, syncLaneMove({ light: true, only: true, lanes: [] }), 9), { ...start, ordersAt: 9, noticesAt: 9 });
  const shell = read("live/Shell.tsx");
  assert.match(shell, /lanesAfterSync\(current, syncLaneMove\(request\), now\)/);
  const follow = shell.slice(shell.indexOf("const followNotification = useCallback("), shell.indexOf("const accessRevoked = useCallback("));
  assert.match(follow, /syncRef\.current\(\{ lanes: others, order, background: !order, only: true \}\)/);
});

test("an offer boundary is spread over 0–30 s, so open apps do not read the catalogue in the same second", () => {
  assert.equal(OFFER_BOUNDARY_SPREAD, 30_000);
  assert.equal(offerBoundaryDelay(() => 0), 0);
  assert.equal(offerBoundaryDelay(() => 0.5), 15_000);
  assert.equal(offerBoundaryDelay(() => 1), 29_999);
  const draws = new Set(Array.from({ length: 1001 }, (_, i) => offerBoundaryDelay(() => i / 1000)));
  assert.ok(draws.size > 900);
  const shell = read("live/Shell.tsx");
  const boundary = shell.slice(shell.indexOf("const offerRefresh = useCallback("), shell.indexOf("const offerTime = useOfferClock("));
  assert.match(boundary, /setTimeout\(/);
  assert.match(boundary, /offerBoundaryDelay\(\)/);
  assert.match(boundary, /syncLight\(\{ catalogue: true, background: false \}\)/);
});

test("the outbox retries with backoff and jitter, never while NetInfo says the connection is down", () => {
  assert.deepEqual(OUTBOX_RETRY, { base: 15_000, max: 5 * MIN, jitter: 0.2, onlineDelay: 5_000 });
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((f) => syncDelay(f, OUTBOX_RETRY, () => 0.5)), [15_000, 30_000, 60_000, 120_000, 240_000, 300_000]);
  assert.equal(syncDelay(0, OUTBOX_RETRY, () => 0), 12_000);
  const outbox = read("live/outbox.ts");
  assert.ok(!/setInterval\(/.test(outbox), "no fixed 15 s timer");
  assert.match(outbox, /createSyncScheduler\(\{ \.\.\.OUTBOX_RETRY,/);
  assert.match(outbox, /if \(!ready \|\| !waiting \|\| netDown\) return;/);
  assert.match(outbox, /addEventListener\?\.\("online", online\)/);
  // A failed attempt is a failure for the backoff; an emptied queue (or one waiting for her) is a success.
  assert.match(outbox, /const flush = useCallback\(async \(\): Promise<boolean> =>/);
  const shell = read("live/Shell.tsx");
  assert.match(shell, /useOutbox\(owner, onSent, supervisorSale, netDown\)/);
  assert.match(shell, /lost: \(\) => \{ if \(mounted\.current\) \{ setStale\(true\); setNetDown\(true\); \} \}/);
  assert.match(shell, /regained: \(\) => \{ if \(mounted\.current\) setNetDown\(false\); cycle\.online\(\); \}/);
});

test("Android: a network the system has not validated is checked once, not declared lost", () => {
  // A captive portal, a network that blocks the system's check, or the moment between wifi and mobile data.
  assert.equal(readingOnline({ isConnected: true, isInternetReachable: false }, "android"), "unverified");
  assert.equal(readingOnline({ isConnected: false, isInternetReachable: false }, "android"), false);
  assert.equal(connectionChange(true, "unverified"), "doubt");
  assert.equal(connectionChange(undefined, "unverified"), "doubt");
  assert.equal(connectionChange(false, "unverified"), "doubt");
  assert.equal(connectionChange("unverified", "unverified"), null);
  assert.equal(connectionChange("unverified", true), "regained");
  assert.equal(connectionChange("unverified", false), "lost");
  const events: string[] = [];
  const feed = createConnectionWatch((change) => events.push(change));
  for (const reading of [true, "unverified", "unverified", null, true, false, "unverified", true] as const) feed(reading);
  assert.deepEqual(events, ["doubt", "regained", "lost", "doubt", "regained"]);
  const shell = read("live/Shell.tsx");
  assert.match(shell, /doubt: \(\) => cycle\.now\(\)/, "one check through the cycle, which keeps a single flight");
  assert.match(read("live/connection.ts"), /handlers: \{ lost\(\): void; regained\(\): void; doubt\?\(\): void \}/);
});

test("Plus: the card's scene follows Plus opening, the return to the app, its own boundaries and the club lane, with no 30 s timer", () => {
  const hook = read("live/plus/ambience/useAmbience.ts");
  assert.ok(!/POLL_MS|setInterval\(/.test(hook), "no 30 s poll");
  assert.match(hook, /export function useAmbience\(account: string, watching: boolean, revision\?: unknown\)/);
  assert.match(hook, /\}, \[account, watching, revision\]\);/);
  assert.match(read("live/plus/PlusHeader.tsx"), /useAmbience\(owner, watching, revised\)/);
  assert.match(read("live/screens/Programme.tsx"), /<PlusHeader owner=\{owner\} revised=\{revised\}/);
  assert.match(read("live/Shell.tsx"), /<ProgrammeScreen key=\{owner\} owner=\{owner\} revised=\{lanes\.clubAt\}/);
});

test("the catalogue has no cursor of its own: nothing read it", () => {
  const moved = afterWorkspaceRead({}, { catalogue: "read", orders: "full" }, { catalogue: true, orders: true }, 7);
  assert.deepEqual(moved, { ordersAt: 7 });
  assert.ok(!/catalogueAt/.test(read("live/workspaceSync.ts")));
});

test("prices that wait for the server's confirmation say so, with the time of the last one, and an offline phone gives that time too", () => {
  assert.equal(priceCheckMessage(0, 30_000), "الأسعار والعروض بانتظار التأكيد، وقد يتغيّر بعضها بعد قليل. تابعي التصفّح. آخر تأكيد قبل أقل من دقيقة.");
  assert.match(priceCheckMessage(0, 5 * MIN), /آخر تأكيد قبل 5 دقائق\.$/);
  const app = read("live/App.tsx"), shell = read("live/Shell.tsx");
  assert.match(app, /setUnconfirmedAt\(out\.mode === "wait" \|\| several \? catalogueSync\.current\.at : undefined\)/,
    "a wait confirms nothing, and several pages, read one after the other, not before the ask that follows them; one page does");
  assert.match(app, /setUnconfirmedAt\(kept\.at\)/, "the copy kept on the phone is as old as its own time");
  assert.match(shell, /\{!shownOffline && pricesShown && shownUnconfirmedAt !== undefined && <PriceCheckNotice since=\{shownUnconfirmedAt\} \/>\}/);
  assert.match(shell, /useBannerPress\(offline, unconfirmedAt\)/, "like the offline banner, it never moves the screen under a press");
  const line = read("live/storefront/PriceCheckNotice.tsx");
  assert.match(line, /<SteadyWhilePressed held=\{pressHeld\}>\{now === undefined \? null/, "nor does its own first moment, which the shell cannot hold");
  assert.match(shell, /<OfflineBanner syncedAt=\{cachedAt \?\? unconfirmedAt \?\? syncedNow\}/);
  // The toast of the return says «محدّثة الآن» only when they are: seen in a browser over a store-wide event being prepared.
  assert.match(shell, /: unconfirmedAt !== undefined \? PRICES_WAIT_AFTER_RETURN : "البيانات محدّثة الآن\."/);
  assert.match(PRICES_WAIT_AFTER_RETURN, /الأسعار والعروض بانتظار التأكيد/);
});
