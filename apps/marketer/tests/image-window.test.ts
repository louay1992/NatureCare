import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWindow, waitInList } from "../../../packages/naturecare-ui/src/imageWindowMeasure.ts";

test("only nearby photos start a read, a pending measurement cannot lose the last scroll", () => {
  const callbacks: ((x: number, y: number, width: number, height: number) => void)[] = [];
  let reads = 0;
  const gate = waitInList({ measureInWindow: cb => callbacks.push(cb) }, () => 740, () => reads++);
  const list = makeWindow();
  const unsubscribe = list.add(gate.check);
  list.scroll();
  callbacks.shift()!(0, 1700, 80, 80);
  assert.equal(reads, 0);
  list.scroll();
  list.scroll();
  assert.equal(callbacks.length, 1);
  callbacks.shift()!(0, 1500, 80, 80);
  callbacks.shift()!(0, 800, 80, 80);
  assert.equal(reads, 1);
  list.scroll();
  unsubscribe();
  list.scroll();
  assert.equal(callbacks.length, 0);
});

test("a visible cell can load during a continuous scroll without waiting for it to stop", () => {
  const callbacks: ((x: number, y: number, width: number, height: number) => void)[] = [];
  let reads = 0;
  const gate = waitInList({ measureInWindow: cb => callbacks.push(cb) }, () => 740, () => reads++);
  for (let i = 0; i < 10; i++) gate.check();
  assert.equal(callbacks.length, 1);
  callbacks.shift()!(0, 100, 45, 50);
  assert.equal(reads, 1);
  assert.equal(callbacks.length, 0);
});

test("recycling a queued row cancels a late measurement, resizing can reveal a pending row", () => {
  let done!: (x: number, y: number, width: number, height: number) => void;
  let height = 600;
  const node = { measureInWindow: (cb: typeof done) => { done = cb; } };
  const old = waitInList(node, () => height, () => assert.fail("stale row"));
  old.check();
  old.cancel();
  done(0, 0, 50, 50);
  let reads = 0;
  const next = waitInList(node, () => height, () => reads++);
  for (const y of [-800, 1300]) {
    next.check();
    done(0, y, 50, 50);
  }
  assert.equal(reads, 0);
  height = 1024;
  next.check();
  done(0, 1300, 50, 50);
  assert.equal(reads, 1);
});

test("FlashList manages its own recycled rows while the price FlatList keeps its image window", () => {
  for (const name of ["Catalog", "ProductsHome", "Orders"]) {
    const screen = readFileSync(new URL("../src/live/screens/" + name + ".tsx", import.meta.url), "utf8");
    assert.match(screen, /<FlashList\b/, name);
    assert.doesNotMatch(screen, /ImageWindow|imageScroll/, name);
  }
  const prices = readFileSync(new URL("../src/live/pricing/PriceList.tsx", import.meta.url), "utf8");
  assert.match(prices, /<ImageWindow>[^<]*<FlatList onScroll=\{imageScroll\}/);
});
