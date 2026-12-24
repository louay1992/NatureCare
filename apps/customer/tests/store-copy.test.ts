// The store a device keeps for the next visit (src/storeCopy.ts): shown at once when it may be, never a half of one, never
// a price known to have ended, and a few stores at most.
import { test } from "node:test";
import assert from "node:assert/strict";
import { holdCopy, keepCopy, keepLinks, readCopy, readLinks, SHOW_MS, soon, type Shelf, type StoreAnswer } from "../src/storeCopy.ts";
import type { StoreRead } from "../src/model.ts";
import { savedAt } from "../src/format.ts";
import { OIL, store } from "./fixture.ts";

const NOW = Date.parse("2026-12-23T18:00:00Z"), DAY = 86400000;
function device(over: Partial<Shelf> = {}) {
  const texts = new Map<string, string>();
  const shelf: Shelf = {
    get: async (keys) => keys.map((k) => texts.get(k) ?? null), keys: async () => [...texts.keys()],
    put: async (entries) => { for (const [k, v] of entries) texts.set(k, v); }, drop: async (keys) => { for (const k of keys) texts.delete(k); },
    piece: Infinity, room: 1e6, stores: 2, ...over,
  };
  return { texts, shelf };
}
const answer = (read: StoreRead, hash: string | null = "h1"): Extract<StoreAnswer, { same: false }> => {
  const value = hash ? { ...read, hash } : read;
  return { same: false, read: value, hash, text: JSON.stringify(value) };
};
const at = (code: string) => store({ store: { ...store().store, code } });

test("the next visit finds the store as the server gave it, with the hash to ask by", async () => {
  const { shelf } = device();
  assert.equal(await readCopy(shelf, "SARA25", NOW), null, "a first visit");
  await keepCopy(shelf, "SARA25", answer(store()), NOW);
  const copy = await readCopy(shelf, "SARA25", NOW + 1000);
  assert.deepEqual({ ...copy!.read, hash: undefined }, { ...store(), hash: undefined });
  assert.deepEqual([copy!.hash, copy!.at, copy!.fresh], ["h1", new Date(NOW).toISOString(), true]);
  assert.equal(await readCopy(shelf, "HALA25", NOW), null, "another store has none");
});

test("a server without the conditional read: the copy is kept all the same, and asked about without a hash", async () => {
  const { shelf } = device();
  await keepCopy(shelf, "SARA25", answer(store(), null), NOW);
  const copy = await readCopy(shelf, "SARA25", NOW);
  assert.deepEqual([copy!.hash, copy!.fresh], [null, true]);
});

test("an old copy, or one from a clock set back, waits for the server but still saves the download", async () => {
  const { shelf } = device();
  await keepCopy(shelf, "SARA25", answer(store()), NOW);
  assert.equal((await readCopy(shelf, "SARA25", NOW + SHOW_MS))!.fresh, true);
  const old = await readCopy(shelf, "SARA25", NOW + SHOW_MS + 1);
  assert.deepEqual([old!.fresh, old!.hash], [false, "h1"]);
  assert.equal((await readCopy(shelf, "SARA25", NOW - 1))!.fresh, false);
  await holdCopy(shelf, "SARA25", "h1", NOW + 8 * DAY);
  const held = await readCopy(shelf, "SARA25", NOW + 9 * DAY);
  assert.deepEqual([held!.fresh, held!.at], [true, new Date(NOW + 8 * DAY).toISOString()], "the server said it holds: its age starts again");
  await holdCopy(shelf, "SARA25", "other", NOW + 12 * DAY);
  assert.equal((await readCopy(shelf, "SARA25", NOW + 12 * DAY))!.at, held!.at, "said of another answer (another tab's)");
});

test("a copy whose discount ended since it was kept is not shown: its prices are not today's", async () => {
  const soon = new Date(NOW + 3600_000).toISOString(), base = store();
  const ending: [string, StoreRead][] = [
    ["her offer", store({ offers: [{ ...base.offers[0], ends_at: soon }] })],
    ["the company's", store({ products: base.products.map((p) => (p.id === OIL ? { ...p, offer: { id: "c1", ends_at: soon } } : p)) })],
    ["a deal", store({ products: base.products.map((p) => (p.id === OIL ? { ...p, deals: [{ id: "d1", kind: "gift", title: "هدية", ends_at: soon }] } : p)) })],
  ];
  for (const [name, read] of ending) {
    const { shelf } = device();
    await keepCopy(shelf, "SARA25", answer(read), NOW);
    assert.equal((await readCopy(shelf, "SARA25", NOW + 3599_000))!.fresh, true, `${name}: still on`);
    assert.equal((await readCopy(shelf, "SARA25", NOW + 3600_000))!.fresh, false, `${name}: ended`);
  }
  // One that had ended before the server answered was no part of its prices.
  const { shelf } = device();
  await keepCopy(shelf, "SARA25", answer(store({ offers: [{ ...base.offers[0], ends_at: "2020-01-01T00:00:00Z" }] })), NOW);
  assert.equal((await readCopy(shelf, "SARA25", NOW + 1000))!.fresh, true);
});

test("a store that is not open leaves nothing on the device", async () => {
  for (const gone of [{ status: "closed" }, { status: "not_found" }, { status: "paused", store: { code: "SARA25", display_name: "معرض سارة" } }] as StoreRead[]) {
    const { shelf, texts } = device({ piece: 100 });
    await keepCopy(shelf, "HALA25", answer(at("HALA25")), NOW);
    const others = [...texts.keys()].length;
    await keepCopy(shelf, "SARA25", answer(store()), NOW);
    await keepCopy(shelf, "SARA25", answer(gone, null), NOW + 1000);
    assert.equal(await readCopy(shelf, "SARA25", NOW + 1000), null, gone.status);
    assert.equal(texts.size, others, "and every piece of it is gone, the other store's untouched");
  }
});

test("a phone keeps it in pieces and puts it together again, emoji included; a shorter store leaves no piece behind", async () => {
  const names = store({ products: store().products.map((p, i) => ({ ...p, name: "🌹🌿".repeat(40 + i) })) });
  for (const piece of [7, 8, 101]) {
    const { shelf, texts } = device({ piece });
    await keepCopy(shelf, "SARA25", answer(names), NOW);
    for (const [k, v] of texts) if (k.startsWith("body.")) {
      assert.ok(v.length <= piece);
      assert.equal(Buffer.from(v, "utf8").toString("utf8"), v, "no half of an emoji, which a phone's storage would lose");
    }
    assert.deepEqual((await readCopy(shelf, "SARA25", NOW))!.read, answer(names).read);
    const long = texts.size;
    await keepCopy(shelf, "SARA25", answer(store(), "h2"), NOW);
    assert.ok(texts.size < long);
    assert.equal((await readCopy(shelf, "SARA25", NOW))!.hash, "h2");
  }
});

test("a half-written, damaged or foreign copy is no copy", async () => {
  const kept = async (change: (texts: Map<string, string>) => void) => {
    const { shelf, texts } = device({ piece: 200 });
    await keepCopy(shelf, "SARA25", answer(store()), NOW);
    change(texts);
    return readCopy(shelf, "SARA25", NOW);
  };
  assert.ok(await kept(() => undefined));
  assert.equal(await kept((t) => t.delete("body.SARA25.1")), null, "a piece missing");
  assert.equal(await kept((t) => t.set("body.SARA25.0", "x".repeat(200))), null, "a piece of something else");
  assert.equal(await kept((t) => t.set("store.SARA25", "{")), null);
  assert.equal(await kept((t) => t.set("store.SARA25", t.get("store.SARA25")!.replace('"v":1', '"v":99'))), null, "another app's shape");
  assert.equal(await kept((t) => t.set("store.SARA25", t.get("store.SARA25")!.replace("h1", "h0"))), null, "the hash of another answer");
  const { shelf } = device();
  await keepCopy(shelf, "SARA25", answer(at("HALA25")), NOW);
  assert.equal(await readCopy(shelf, "SARA25", NOW), null, "another seller's store");
  assert.equal(await readCopy({ ...shelf, get: async () => { throw Error("blocked"); } }, "SARA25", NOW), null, "a blocked storage");
});

test("the last stores she visited are kept, and none too large for the device", async () => {
  const { shelf, texts } = device();
  await keepCopy(shelf, "AAAAA1", answer(at("AAAAA1")), NOW);
  await keepCopy(shelf, "BBBBB2", answer(at("BBBBB2")), NOW + 1000);
  await holdCopy(shelf, "AAAAA1", "h1", NOW + 2000);
  await keepCopy(shelf, "CCCCC3", answer(at("CCCCC3")), NOW + 3000);
  assert.deepEqual([...texts.keys()].filter((k) => k.startsWith("store.")).sort(), ["store.AAAAA1", "store.CCCCC3"], "the one visited longest ago made room");
  assert.equal([...texts.keys()].some((k) => k.includes("BBBBB2")), false);
  const small = device({ room: 10 });
  await keepCopy(small.shelf, "SARA25", answer(store()), NOW);
  assert.equal(small.texts.size, 0);
});

test("a storage that never answers is given up on after a moment; one that answers is waited for", async () => {
  const started = Date.now();
  assert.equal(await soon(new Promise<string>(() => undefined), "nothing"), "nothing");
  assert.ok(Date.now() - started < 3000);
  assert.equal(await soon(Promise.resolve("kept"), "nothing"), "kept");
});

test("the links of her photos are kept while they are good", async () => {
  const { shelf } = device();
  assert.deepEqual(await readLinks(shelf, NOW), {});
  await keepLinks(shelf, { a: { url: "https://x/a", until: NOW + 1000 }, b: { url: "https://x/b", until: NOW - 1 } }, NOW);
  assert.deepEqual(await readLinks(shelf, NOW), { a: { url: "https://x/a", until: NOW + 1000 } });
  assert.deepEqual(await readLinks(shelf, NOW + 1000), {});
});

test("when the copy was kept, in words: its hour today, and its day before that", () => {
  const now = new Date("2026-12-23T18:00:00Z");
  assert.match(savedAt("2026-12-23T14:00:00Z", now), /^الساعة /);
  assert.match(savedAt("2026-12-21T14:00:00Z", now), /كانون الأول.* الساعة /);
});
