// Phase B of the change-only catalogue sync (catalogue-delta spec §10.2, cataloguePages v2): the copy of her workspace on
// the phone is written as pages plus one manifest. Cards are bucketed by group key, labels by product, her orders and the
// card order by offset. A page whose contents are the very objects already written is never written again, so a sync
// that changes one product writes one card page and the manifest; the manifest goes last, so a crash leaves the previous
// copy readable, and pages no manifest names any more are swept. A restored copy seeds the same memory, so the first
// save after a relaunch writes only what changed. The v1 copy (index + pages) is still read.
import assert from "node:assert/strict";
import test from "node:test";
import { createSnapshotPages, recordPageIo, withTabLock, writePages, type PageIo } from "../src/live/cataloguePages.ts";
import type { Product } from "../src/live/model.ts";

const card = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id, category_id: "c", description: "", price: 1, max_profit: 1, max_order_qty: null, media: [], ...extra }) as Product;
function memory() {
  const pages = new Map<string, string>();
  let manifest: string | null = null;
  const log: string[] = [];
  const io: PageIo = {
    readManifest: async () => (manifest === null ? null : JSON.parse(manifest)),
    readPage: async (name) => { const raw = pages.get(name); if (raw === undefined) throw Error("missing " + name); return JSON.parse(raw); },
    writePage: async (name, data) => { log.push("page"); pages.set(name, JSON.stringify(data)); },
    writeManifest: async (value) => { log.push("manifest"); manifest = JSON.stringify(value); },
    sweep: async (keep) => { for (const name of [...pages.keys()]) if (!keep.has(name)) { pages.delete(name); log.push("sweep"); } },
    committed: async () => (manifest === null ? null : new Set(Object.values((JSON.parse(manifest) as { pages: Record<string, string[]> }).pages).flat())),
  };
  return { io, pages, log, reset: () => { log.length = 0; } };
}
const workspace = (products: ReturnType<typeof card>[], orders: { id: string }[] = [], labels: Record<string, unknown> = {}) => ({
  at: 1, sessionId: "s", supervisorSale: false,
  snapshot: { profile: { id: "u", name: "م" }, catalog: { categories: [{ id: "c" }], provinces: [], areas: [], products }, orders },
  catalogue: { cursor: "c1.a", nextChangeAt: null, labels: { checked_at: "t", multi_provinces: ["p"], products: labels } },
});

test("a workspace round-trips through pages; an unchanged save writes nothing but the manifest", async () => {
  const m = memory();
  const pages = createSnapshotPages();
  const products = Array.from({ length: 300 }, (_, i) => card("p" + i));
  const value = workspace(products, [{ id: "o1" }], { p1: { state: "immediate" } });
  await pages.write("workspace.u", value, m.io);
  assert.equal(m.log.at(-1), "manifest", "the manifest goes last");
  const written = m.log.filter((x) => x === "page").length;
  assert.ok(written > 10, `${written} pages`);
  assert.deepEqual(await pages.read("workspace.u", m.io), value);
  m.reset();
  await pages.write("workspace.u", { ...value, snapshot: { ...value.snapshot } }, m.io);
  assert.deepEqual(m.log, ["manifest"], "the very same objects: no page written");
});

test("one changed card writes one card page; a moved card also the order pages it shifts", async () => {
  const m = memory();
  const pages = createSnapshotPages();
  const products = Array.from({ length: 1200 }, (_, i) => card("p" + i));
  const value = workspace(products);
  await pages.write("workspace.u", value, m.io);
  m.reset();
  const next = [...products];
  next[7] = card("p7", { price: 2 });
  await pages.write("workspace.u", workspace(next), m.io);
  assert.equal(m.log.filter((x) => x === "page").length, 1);
  assert.equal(m.log.filter((x) => x === "sweep").length, 1, "the replaced page is swept");
  assert.deepEqual((await pages.read("workspace.u", m.io) as typeof value).snapshot.catalog.products[7], next[7]);
  m.reset();
  const moved = [next[1199], ...next.slice(0, 1199)];
  await pages.write("workspace.u", workspace(moved), m.io);
  const order = m.log.filter((x) => x === "page").length;
  assert.ok(order >= 1 && order <= 4, `${order} pages for a moved card (order pages only)`);
  assert.deepEqual((await pages.read("workspace.u", m.io) as typeof value).snapshot.catalog.products.map((p) => p.id), moved.map((p) => p.id));
});

test("a restored copy seeds the memory: the first save after a relaunch writes only what changed", async () => {
  const m = memory();
  const products = Array.from({ length: 500 }, (_, i) => card("p" + i));
  await createSnapshotPages().write("workspace.u", workspace(products, [{ id: "o1" }], { p1: { s: 1 } }), m.io);
  const relaunch = createSnapshotPages();
  const restored = await relaunch.read("workspace.u", m.io) as ReturnType<typeof workspace>;
  m.reset();
  const list = [...restored.snapshot.catalog.products];
  list[3] = card("p3", { price: 9 });
  await relaunch.write("workspace.u", { ...restored, snapshot: { ...restored.snapshot, catalog: { ...restored.snapshot.catalog, products: list } } }, m.io);
  assert.equal(m.log.filter((x) => x === "page").length, 1);
});

test("a write that fails before its manifest leaves the previous copy readable", async () => {
  const m = memory();
  const pages = createSnapshotPages();
  const value = workspace(Array.from({ length: 100 }, (_, i) => card("p" + i)));
  await pages.write("workspace.u", value, m.io);
  const broken = { ...m.io, writeManifest: async () => { throw Error("disk"); } };
  const next = [...value.snapshot.catalog.products];
  next[0] = card("p0", { price: 5 });
  await assert.rejects(pages.write("workspace.u", workspace(next), broken));
  assert.deepEqual(await pages.read("workspace.u", m.io), value);
  m.reset();
  await pages.write("workspace.u", workspace(next), m.io);
  assert.equal(m.log.filter((x) => x === "page").length, 1, "the failed write did not poison the memory");
});

test("a superseded write stops at a page boundary and publishes nothing", async () => {
  const m = memory();
  const pages = createSnapshotPages();
  let left = 3;
  await assert.rejects(pages.write("workspace.u", workspace(Array.from({ length: 400 }, (_, i) => card("p" + i))), m.io, () => left-- > 0), /superseded/);
  assert.equal(await m.io.readManifest(), null);
});

test("the v1 copy (index and pages) is still read, with no cursor", async () => {
  const m = memory();
  const value = { at: 1, snapshot: { profile: { id: "u" }, catalog: { categories: [], provinces: [], areas: [], products: [card("a")] }, orders: [] } };
  const parts = new Map<string, unknown>();
  await writePages("workspace.u", value, async (part, data) => { parts.set(part, data); });
  const io = { ...m.io, readManifest: async () => null, readV1: async (part: string) => parts.get(part) };
  assert.deepEqual(await createSnapshotPages().read("workspace.u", io), value);
});

test("two tabs on one store: a page the other tab swept is written again, never named by a later manifest", async () => {
  const m = memory();
  const tabA = createSnapshotPages(), tabB = createSnapshotPages();
  let a = Array.from({ length: 200 }, (_, i) => card("p" + i));
  await tabA.write("workspace.u", workspace(a), m.io);
  const opened = await tabB.read("workspace.u", m.io) as ReturnType<typeof workspace>;
  const b = opened.snapshot.catalog.products.map((p) => ({ ...p, name: p.name + "B" }));
  await tabB.write("workspace.u", workspace(b), m.io);
  a = a.map((p, i) => (i === 0 ? card("p0", { price: 2 }) : p));
  await tabA.write("workspace.u", workspace(a), m.io);
  const next = await createSnapshotPages().read("workspace.u", m.io) as ReturnType<typeof workspace>;
  assert.deepEqual(next.snapshot.catalog.products, a);
});

// The web's records (vault.web.ts): every page is its own record under `snap:<key>:page:`. Under the tabs' lock the sweep
// removes every page record no manifest names (an interrupted write's), and removing the copy removes them all.
function records() {
  const map = new Map<string, unknown>();
  return {
    map,
    store: {
      get: async (name: string) => (map.has(name) ? structuredClone(map.get(name)) : null),
      set: async (name: string, value: unknown) => { map.set(name, structuredClone(value)); },
      remove: async (name: string) => { map.delete(name); },
      names: async (prefix: string) => [...map.keys()].filter((name) => name.startsWith(prefix)),
    },
  };
}
test("web records: an interrupted write's pages are swept by the next write under the lock, and removed with the copy", async () => {
  const r = records();
  const pages = createSnapshotPages();
  const products = Array.from({ length: 300 }, (_, i) => card("p" + i));
  await pages.write("workspace.u", workspace(products), recordPageIo("workspace.u", r.store, () => true, true));
  const named = () => [...r.map.keys()].filter((name) => name.includes(":page:")).length;
  const settled = named();
  const broken = { ...recordPageIo("workspace.u", r.store, () => true, true), writeManifest: async () => { throw Error("closed"); } };
  await assert.rejects(pages.write("workspace.u", workspace(products.map((p) => ({ ...p, price: 3 }))), broken));
  assert.ok(named() > settled, "the interrupted write left pages no manifest names");
  await pages.write("workspace.u", workspace(products), recordPageIo("workspace.u", r.store, () => true, true));
  assert.equal(named(), settled, "the next write under the lock sweeps them");
  r.map.set("snap:workspace.u:page:orphan", 1);
  await recordPageIo("workspace.u", r.store, () => true, true).removeAll();
  assert.deepEqual([...r.map.keys()].filter((name) => name.startsWith("snap:workspace.u:")), []);
});

test("the tabs' lock: one exclusive Web Lock per copy when the browser has them, else the job runs without (not exclusive)", async () => {
  const held: string[] = [];
  let inside = 0, most = 0;
  const locks = { request: async <T,>(name: string, job: () => Promise<T>) => { held.push(name); return job(); } };
  assert.equal(await withTabLock(locks, "workspace.u", async (exclusive) => exclusive), true);
  assert.deepEqual(held, ["naturecare-snapshot:workspace.u"]);
  assert.equal(await withTabLock(undefined, "workspace.u", async (exclusive) => exclusive), false);
  const queue = { tail: Promise.resolve() as Promise<unknown>, request<T>(_name: string, job: () => Promise<T>) { const run = this.tail.then(job); this.tail = run.catch(() => {}); return run; } };
  const job = async () => { inside++; most = Math.max(most, inside); await new Promise((r) => setTimeout(r, 2)); inside--; };
  await Promise.all([withTabLock(queue, "k", job), withTabLock(queue, "k", job)]);
  assert.equal(most, 1, "two tabs' jobs never overlap");
});

test("a copy forgotten (sign-out) while its write is under way is not remembered: the next write names no erased page", async () => {
  const m = memory();
  const { committed: _shared, ...phone } = m.io;
  const pages = createSnapshotPages();
  const products = Array.from({ length: 200 }, (_, i) => card("p" + i));
  await pages.write("workspace.u", workspace(products), phone);
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const changed = products.map((p, i) => (i === 0 ? card("p0", { price: 4 }) : p));
  const pending = pages.write("workspace.u", workspace(changed), { ...phone, writeManifest: async (v) => { await gate; await phone.writeManifest(v); } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  pages.forget("workspace.u");
  release();
  await pending;
  m.pages.clear();
  await pages.write("workspace.u", workspace(changed), phone);
  assert.deepEqual((await createSnapshotPages().read("workspace.u", phone) as ReturnType<typeof workspace>).snapshot.catalog.products, changed);
});

// Opening with the copy kept on the phone (tests/e2e/review-skeleton-loading.cjs, #525): read one record after another,
// 64 card buckets took 2.5 s while the shell opened, so her profile always answered first and the copy was never shown.
test("a small catalogue's copy is a few pages: an empty bucket is neither written nor read", async () => {
  const m = memory();
  const products = Array.from({ length: 5 }, (_, i) => card("p" + i));
  const value = workspace(products, [{ id: "o1" }]);
  const pages = createSnapshotPages();
  await pages.write("workspace.u", value, m.io);
  const written = m.log.filter((x) => x === "page").length;
  assert.ok(written <= 7, `${written} pages for 5 cards, their order and one order`);
  let reads = 0;
  const io = { ...m.io, readPage: async (name: string) => { reads++; return m.io.readPage(name); } };
  const relaunch = createSnapshotPages();
  assert.deepEqual(await relaunch.read("workspace.u", io), value);
  assert.equal(reads, written);
  // A bucket that empties and one that fills again still round-trip, with only their own pages written.
  m.reset();
  await pages.write("workspace.u", workspace(products.slice(1), [{ id: "o1" }]), m.io);
  assert.deepEqual((await createSnapshotPages().read("workspace.u", m.io) as typeof value).snapshot.catalog.products, products.slice(1));
  await pages.write("workspace.u", value, m.io);
  assert.deepEqual(await createSnapshotPages().read("workspace.u", m.io), value);
});

test("the pages are read a few at a time, each in its own place; a missing one refuses the copy", async () => {
  const m = memory();
  const products = Array.from({ length: 1200 }, (_, i) => card("p" + i));
  const value = workspace(products, Array.from({ length: 200 }, (_, i) => ({ id: "o" + i })), { p1: { s: 1 }, p2: { s: 2 } });
  await createSnapshotPages().write("workspace.u", value, m.io);
  let inFlight = 0, most = 0, turn = 0;
  // Later pages answer before earlier ones, as a store may.
  const readPage = async (name: string) => {
    most = Math.max(most, ++inFlight);
    await new Promise((resolve) => setTimeout(resolve, turn++ % 2 ? 0 : 3));
    inFlight--;
    return m.io.readPage(name);
  };
  assert.deepEqual(await createSnapshotPages().read("workspace.u", { ...m.io, readPage }), value);
  assert.equal(most, 8, "eight at once, not one after another and not all of them");
  m.pages.delete([...m.pages.keys()][20]);
  await assert.rejects(createSnapshotPages().read("workspace.u", m.io), /missing/);
});
