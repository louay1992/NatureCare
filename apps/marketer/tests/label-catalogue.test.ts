// Review of PR 2: the shared availability labels' state (storefront/labelCatalogue.ts, which availabilityService.ts runs)
// driven with a stub server read and a stub vault. Sign-out and a change of account forget the labels: a read or a
// restore still in flight for the earlier account must not put its labels, its failure or its copy on the phone after it.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { LABELS_KEY, createLabelCatalogue, type LabelStatus } from "../src/live/storefront/labelCatalogue.ts";
import { LABELS_COPY_EVERY } from "../src/live/workspaceSync.ts";

type Labels = { checked_at?: string; products: Record<string, string>; multi_provinces: string[] };
const labels = (state: string, at = "2026-12-19T10:00:00Z"): Labels => ({ checked_at: at, products: { p1: state }, multi_provinces: [] });
const cell = <T,>(value: T) => ({ value, get() { return this.value; }, set(next: T) { this.value = next; } });
const deferred = <T,>() => { let resolve!: (v: T) => void, reject!: (e: unknown) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const settle = () => new Promise((r) => setTimeout(r, 0));

function harness() {
  const store = new Map<string, unknown>();
  const writes: string[] = [];
  const reads: ReturnType<typeof deferred<Labels | null>>[] = [];
  let now = 1_000_000;
  const vault = {
    get: async <T,>(key: string) => (store.has(key) ? store.get(key) as T : null),
    set: async (key: string, value: unknown) => { writes.push("set " + key); store.set(key, value); },
    remove: async (key: string) => { writes.push("remove " + key); store.delete(key); },
  };
  const shown = cell<Labels | null | undefined>(undefined);
  const status = cell<LabelStatus>({ failures: 0, at: 0, loading: false, next: 0 });
  const catalogue = createLabelCatalogue<Labels>({
    read: () => { const d = deferred<Labels | null>(); reads.push(d); return d.promise; },
    parse: (saved) => (saved && typeof saved === "object" && "products" in saved ? saved as Labels : null),
    vault, labels: shown, status, retryDelay: (failures) => failures * 5_000, now: () => now,
  });
  return { store, writes, reads, shown, status, catalogue, vault, tick(ms: number) { now += ms; }, get now() { return now; } };
}

test("a read that started before the account changed does not set its labels, its copy or its time after it", async () => {
  const h = harness();
  const before = h.catalogue.load();
  assert.equal(h.status.get().loading, true);
  await h.catalogue.forget();
  assert.deepEqual(h.status.get(), { failures: 0, at: 0, loading: false, next: 0 }, "the refresh state is reset");
  assert.equal(h.shown.get(), undefined);
  h.reads[0].resolve(labels("available"));
  await before;
  await settle();
  assert.equal(h.shown.get(), undefined, "the earlier account's labels never reach the next account");
  assert.deepEqual(h.status.get(), { failures: 0, at: 0, loading: false, next: 0 });
  assert.deepEqual(h.writes, ["remove " + LABELS_KEY], "only the forget touched the phone");
});

test("a failure that lands after the account changed is not counted for the next account", async () => {
  const h = harness();
  const before = h.catalogue.load();
  await h.catalogue.forget();
  h.reads[0].reject(new Error("offline"));
  await before;
  assert.deepEqual(h.status.get(), { failures: 0, at: 0, loading: false, next: 0 });
});

test("after forget a new read starts at once instead of joining the earlier account's read", async () => {
  const h = harness();
  void h.catalogue.load();
  await h.catalogue.forget();
  const next = h.catalogue.load();
  assert.equal(h.reads.length, 2, "a second server read for the new account");
  h.reads[1].resolve(labels("unavailable"));
  await next;
  assert.deepEqual(h.shown.get(), labels("unavailable"));
  assert.equal(h.status.get().at, h.now);
  assert.deepEqual(h.writes, ["remove " + LABELS_KEY, "set " + LABELS_KEY]);
});

test("a restore from the phone that lands after forget is dropped", async () => {
  const h = harness();
  h.store.set(LABELS_KEY, labels("available"));
  const get = deferred<unknown>();
  h.vault.get = (() => get.promise) as typeof h.vault.get;
  h.catalogue.restore();
  await h.catalogue.forget();
  get.resolve(labels("available"));
  await settle();
  assert.equal(h.shown.get(), undefined);
  h.catalogue.restore();
  await settle();
  assert.equal(h.shown.get(), undefined, "restore runs once per launch, as before");
});

test("unchanged labels keep their object and are written at most once per safety cycle", async () => {
  const h = harness();
  const first = h.catalogue.load(); h.reads[0].resolve(labels("available")); await first;
  const shown = h.shown.get();
  h.tick(2 * 60_000);
  const second = h.catalogue.load(true); h.reads[1].resolve(labels("available", "2026-12-19T10:02:00Z")); await second;
  assert.equal(h.shown.get()?.products, shown?.products, "the products object is kept");
  assert.equal(h.shown.get()?.checked_at, "2026-12-19T10:02:00Z");
  assert.deepEqual(h.writes, ["set " + LABELS_KEY], "no second write");
  h.tick(LABELS_COPY_EVERY);
  const third = h.catalogue.load(true); h.reads[2].resolve(labels("available", "2026-12-19T10:20:00Z")); await third;
  assert.deepEqual(h.writes, ["set " + LABELS_KEY, "set " + LABELS_KEY], "written again once a safety cycle passed");
  // After forget the copy is written with the next read even when the labels match the forgotten ones.
  await h.catalogue.forget();
  const fourth = h.catalogue.load(true); h.reads[3].resolve(labels("available", "2026-12-19T10:21:00Z")); await fourth;
  assert.equal(h.writes.at(-1), "set " + LABELS_KEY);
});

test("a failed read waits its retry delay unless forced, and a server without availability clears the copy", async () => {
  const h = harness();
  const first = h.catalogue.load(); h.reads[0].reject(new Error("offline")); await first;
  assert.deepEqual(h.status.get(), { failures: 1, at: 0, loading: false, next: h.now + 5_000 });
  await h.catalogue.load();
  assert.equal(h.reads.length, 1, "not before the retry time");
  const forced = h.catalogue.load(true); h.reads[1].resolve(null); await forced;
  assert.equal(h.shown.get(), null);
  assert.deepEqual(h.status.get(), { failures: 0, at: h.now, loading: false, next: 0 });
  assert.equal(h.writes.at(-1), "remove " + LABELS_KEY);
});

test("availabilityService runs the label catalogue", () => {
  const service = readFileSync(new URL("../src/live/storefront/availabilityService.ts", import.meta.url), "utf8");
  assert.match(service, /createLabelCatalogue\(\{/);
  assert.match(service, /export const loadAvailabilityCatalogue = \(force = false\) => labelCatalogue\.load\(force\);/);
  assert.match(service, /export const forgetAvailabilityCatalogue = \(\) => labelCatalogue\.forget\(\);/);
  assert.ok(!/let labelsGeneration/.test(service), "one copy of the state, in labelCatalogue.ts");
});

// Phase B of the change-only catalogue sync (catalogue-delta spec §7, §10.2, §21.3): the labels come with the catalogue
// sync as a lane, kept with the workspace copy. Once the sync gives them, the separate read and its copy stop.
test("labels from the catalogue sync: shown at once, no separate read or copy, the old copy removed once", async () => {
  const h = harness();
  const lane = labels("immediate");
  h.catalogue.accept(lane);
  assert.equal(h.shown.get(), lane);
  assert.deepEqual(h.status.get(), { failures: 0, at: h.now, loading: false, next: 0 });
  await settle();
  assert.deepEqual(h.writes, ["remove " + LABELS_KEY], "the separate copy goes once");
  await h.catalogue.load(true);
  assert.equal(h.reads.length, 0, "no marketer_availability_catalogue read while the sync gives the labels");
  h.tick(1_000);
  h.catalogue.accept(lane);
  assert.equal(h.status.get().at, h.now, "an unchanged lane still says when the labels were confirmed");
  assert.deepEqual(h.writes, ["remove " + LABELS_KEY]);
  const next = labels("hidden");
  h.catalogue.accept(next);
  assert.equal(h.shown.get(), next);
  // A server without the sync (the old full read): back to the separate read.
  h.catalogue.accept(null);
  const read = h.catalogue.load(true);
  assert.equal(h.reads.length, 1);
  h.reads[0].resolve(labels("immediate")); await read;
  // Sign-out leaves the sync mode too: the next account starts as a fresh launch.
  h.catalogue.accept(lane);
  await h.catalogue.forget();
  const again = h.catalogue.load(true);
  assert.equal(h.reads.length, 2);
  h.reads[1].resolve(null); await again;
});

test("labels restored with the copy on the phone keep the copy's time: an old copy still looks old", () => {
  const h = harness();
  const keptAt = h.now - 900_000;
  h.catalogue.accept(labels("immediate"), keptAt);
  assert.equal(h.status.get().at, keptAt, "not «confirmed now»: the notice that labels may have changed stays");
  h.catalogue.accept(labels("immediate"));
  assert.equal(h.status.get().at, h.now, "the next sync confirms them now");
});

// Review of round 5: a wait retry that brought no new label re-rendered every label and its notice every 2-3 s, or (when
// it was skipped) left the time of the last confirmation behind.
test("labels confirmed again by a wait retry: their time moves, nothing is drawn again", () => {
  const h = harness();
  h.catalogue.accept(labels("immediate"));
  const shown = h.shown.get(), status = h.status.get();
  let sets = 0;
  for (const c of [h.shown, h.status] as { set(next: unknown): void }[]) { const set = c.set; c.set = function (next) { sets++; set.call(this, next); }; }
  h.tick(2_000);
  h.catalogue.confirm("2026-12-19T10:00:02Z");
  assert.equal(sets, 0, "no store is set: no listener runs");
  assert.equal(h.shown.get(), shown);
  assert.equal(h.status.get(), status);
  assert.equal(h.status.get().at, h.now, "confirmed now");
  assert.equal(h.shown.get()!.checked_at, "2026-12-19T10:00:02Z", "the notice's «آخر تحقق»");
  // The separate read's labels (a server without the sync) are not the sync's to confirm.
  h.catalogue.accept(null);
  h.tick(2_000);
  h.catalogue.confirm("2026-12-19T10:00:04Z");
  assert.equal(h.status.get().at, h.now - 2_000);
});

test("App confirms unchanged labels on a wait retry without showing them again", () => {
  const app = readFileSync(new URL("../src/live/App.tsx", import.meta.url), "utf8");
  const sync = app.slice(app.indexOf("const syncCatalog = async"), app.indexOf("const usableCache ="));
  assert.match(sync, /if \(retry && out\.state\.labels === start\.labels\) \{ if \(out\.mode !== "legacy"\) confirmSyncedLabels\(out\.state\.labels\); \}\s+else acceptSyncedLabels\(out\.mode === "legacy" \? null : out\.state\.labels\);/);
  const service = readFileSync(new URL("../src/live/storefront/availabilityService.ts", import.meta.url), "utf8");
  assert.match(service, /export const confirmSyncedLabels = [^\n]+labelCatalogue\.confirm\(/);
});
