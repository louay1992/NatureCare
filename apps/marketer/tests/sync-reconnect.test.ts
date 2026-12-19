// Review of PR 2: the connection coming back re-reads every side panel that was asked to re-read while the app was
// offline, as the full refresh of the offline check did before. A light probe moves only the notices (and the lanes
// already due), so without this a wallet or Plus read that failed offline waited 5 or 10 minutes while the reconnect toast
// said «البيانات محدّثة الآن».
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { initialLanes, lanesAfterSync, lanesOnReconnect, type Lanes } from "../src/live/workspaceSync.ts";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const SEC = 1_000;

test("an offline launch whose light probe succeeds re-reads the wallet, Plus and the orders' side reads", () => {
  // Opened from the copy on the phone: every lane starts at the launch, and the launch is offline.
  const launch = 1_000_000;
  let lanes: Lanes = initialLanes(launch);
  const offlineUntil = launch + 40 * SEC; // the last moment the screen was still offline
  // The check's light sync (the connection came back) succeeds 45 s later. Owner, 19 December 2026: every sync moves
  // every lane, so that sync already re-reads the wallet, Plus and the orders' side reads.
  const back = launch + 45 * SEC;
  lanes = lanesAfterSync(lanes, { kind: "light" }, back);
  assert.deepEqual(lanes, { ordersAt: back, noticesAt: back, walletAt: back, clubAt: back });
  assert.equal(lanesOnReconnect(lanes, offlineUntil, back + 3), lanes, "and nothing is read twice");
  // Back online through App's own resume sync (no lane moved by it): the lanes left from the offline period move.
  const resumed = lanesOnReconnect(initialLanes(launch), offlineUntil, back + 3);
  assert.deepEqual(resumed, { ordersAt: back + 3, noticesAt: back + 3, walletAt: back + 3, clubAt: back + 3 });
});

test("a lane moved while offline (its read failed) is read again; a lane the reconnecting sync moved is not", () => {
  const start = initialLanes(0);
  // While offline she closed the wallet (touchLanes: every lane) at 20 s; the reads failed.
  const touched = lanesAfterSync(start, { kind: "full" }, 20 * SEC);
  const offlineUntil = 30 * SEC;
  // Back online through a pull to refresh at 50 s: a full sync moved every lane after the offline period.
  const pulled = lanesAfterSync(touched, { kind: "full" }, 50 * SEC);
  assert.equal(lanesOnReconnect(pulled, offlineUntil, 51 * SEC), pulled, "nothing is read twice: the same object comes back");
  // Back online through the App's own resume sync (no lane moved by it): every lane is read again.
  assert.deepEqual(lanesOnReconnect(touched, offlineUntil, 51 * SEC), { ordersAt: 51 * SEC, noticesAt: 51 * SEC, walletAt: 51 * SEC, clubAt: 51 * SEC });
});

test("Shell moves the lanes when the connection comes back, before the toast says the data is up to date", () => {
  const shell = read("live/Shell.tsx");
  const effect = shell.slice(shell.indexOf("const wasOffline = useRef(offline);"), shell.indexOf("const outboxActions: OutboxActions"));
  assert.ok(effect.includes("lanesOnReconnect(current, offlineUntil.current"), "the reconnect effect re-reads the lanes left from the offline period");
  assert.ok(effect.indexOf("lanesOnReconnect(") < effect.indexOf("البيانات محدّثة الآن"));
  // offlineUntil follows every offline render, including a lane moved while offline.
  assert.match(shell, /useEffect\(\(\) => \{ if \(offline\) offlineUntil\.current = Date\.now\(\); \}, \[offline, lanes\]\);/);
});
