import test from "node:test";
import assert from "node:assert/strict";
import { PricingStore } from "../src/live/pricing/store.ts";
import { oldTemplates } from "../src/live/pricing/oldTemplatesModel.ts";
import { sellerBackend, teamBackend } from "../src/live/pricing/service.ts";

type D = { n: number };
const dropped = () => Object.assign(new Error("offline"), { connection: true });

test("a lost answer is asked for again with the same operation, and only then is there a result", async () => {
  const store = new PricingStore<D>(async () => ({ n: 0 }), [0, 0]);
  const seen: boolean[] = [];
  store.subscribe(() => seen.push(store.get().checking));
  let calls = 0;
  const done = await store.send("apply", async () => { if (++calls < 3) throw dropped(); return { n: 7, status: "ok" as const }; });
  assert.deepEqual([calls, done?.n, store.get().data?.n, store.get().busy, seen.includes(true), store.get().checking], [3, 7, 7, undefined, true, false]);
});

test("while the result is unknown nothing else is sent; checking again settles it", async () => {
  const store = new PricingStore<D>(async () => ({ n: 0 }), []);
  let up = false, others = 0;
  await assert.rejects(store.send("apply", async () => { if (!up) throw dropped(); return { n: 1 }; }), /قد تكون العملية تمّت/);
  assert.equal(store.get().unsure, true);
  assert.equal(await store.send("apply", async () => { others++; return { n: 9 }; }), undefined);
  up = true;
  assert.equal((await store.check())?.n, 1);
  assert.deepEqual([others, store.get().unsure], [0, false]);
});

test("a second tap sends nothing, and a refusal is the server's own words", async () => {
  const store = new PricingStore<D>(async () => ({ n: 0 }), []);
  let calls = 0;
  const once = () => store.send("save", async () => { calls++; return { n: 1 }; });
  await Promise.all([once(), once()]);
  assert.equal(calls, 1);
  await assert.rejects(store.send("save", async () => { throw new Error("الاسم طويل"); }), /الاسم طويل/);
  assert.deepEqual([store.get().unsure, store.get().data?.n], [false, 1]);
});

test("an older read never replaces a write's answer, and a failed read keeps what is on screen", async () => {
  let give: (d: D) => void = () => {};
  const store = new PricingStore<D>(() => new Promise<D>(done => { give = done; }), []);
  const read = store.read();
  await store.send("apply", async () => ({ n: 5 }));
  give({ n: 1 });
  await read;
  assert.equal(store.get().data?.n, 5);
  const failing = new PricingStore<D>(async () => { throw new Error("تعذّر"); }, []);
  await failing.read();
  assert.deepEqual([failing.get().error, failing.get().loading], ["تعذّر", false]);
});

test("old device templates move with a stable source, amounts kept apart, smart curves left alone", () => {
  const kept = [{ name: "عيد", rule: { kind: "percent", value: 9 } }, { name: "عيد", rule: { kind: "percent", value: 9 } }, { name: "ثابت", rule: { kind: "amount", value: 150 } },
    { name: "منحنى", rule: { kind: "smart", plan: "boost" } }, { name: "شرائح", method: "percent", plan: { name: "شرائح", limits: [1000], values: [8, 6] } }, null, { name: "", rule: { kind: "percent", value: 5 } }];
  const items = oldTemplates(kept);
  assert.deepEqual(items.map(i => [i.kind, i.name, i.values.length]), [["percent", "عيد", 6], ["amount", "ثابت", 6], ["percent", "شرائح", 2]]);
  assert.deepEqual(oldTemplates(kept).map(i => i.source), items.map(i => i.source));
  assert.equal(new Set(items.map(i => i.source)).size, 3);
  assert.ok(items.every(i => i.source.length <= 120));
  assert.deepEqual(oldTemplates("x"), []);
});

test("an untouched plan is sent as the plan; edited rates as her own; and another team's answer is refused", async () => {
  const seen: unknown[] = [];
  const plan = (v: number) => ({ name: "", limits: [1000], values: [v, v] });
  const book = { prefs: {}, templates: [], applied: {}, guidance: { bands: [] }, book: { revision: 1, percent: [plan(1), plan(2), plan(3)] } };
  const back = sellerBackend((async (_: string, args: unknown) => { seen.push(args); return book; }) as never);
  const desk = { scope: "", plans: [plan(1), plan(2), plan(3)].map((p, i) => ({ ...p, key: String(i) })) } as never;
  const outcome = { count: 1, products: 1, before: 0, after: 5, high: 0, capped: 0, kept: {} } as never;
  await back.apply(book as never, desk, { op: "o", plan: { limits: [1000], values: [2, 2] }, base: "1", outcome });
  await back.apply(book as never, desk, { op: "o", plan: { limits: [1000], values: [2, 5] }, base: "1", outcome });
  assert.deepEqual(seen.map(a => { const { slot, base, scope } = (a as { p: Record<string, unknown> }).p; return [slot, base, scope]; }), [[1, 1, null], [null, 1, null]]);
  await assert.rejects(teamBackend((async () => ({ team_id: "other" })) as never, "mine").read(), /فريق/);
});

test("while new products are priced for her, opening her prices also prices what is due, and only then", async () => {
  const plan = { name: "", limits: [1000], values: [1, 1] };
  const desk = (active: boolean, n: number) => ({ prefs: { a: [n, false, "1"] }, templates: [], applied: {}, guidance: { bands: [] },
    book: { revision: 1, percent: [plan, plan, plan] }, auto: { active, template: null, scope: null, activated_at: null, issues: [], pending: 0 } });
  const read = async (active: boolean, run: () => unknown = () => desk(active, 2)) => {
    const calls: string[] = [];
    const answer = await sellerBackend((async (name: string) => { calls.push(name); return name === "seller_auto_run" ? run() : desk(active, 1); }) as never).read();
    return [calls, answer.prefs.a[0]];
  };
  assert.deepEqual(await read(false), [["seller_pricing_desk"], 1]);
  assert.deepEqual(await read(true), [["seller_pricing_desk", "seller_auto_run"], 2]);
  assert.deepEqual(await read(true, () => { throw new Error("busy"); }), [["seller_pricing_desk", "seller_auto_run"], 1], "her prices still open when it cannot run now");
});
