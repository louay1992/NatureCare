import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = (path: string) => readFileSync(new URL("../src/live/" + path, import.meta.url), "utf8");

// react-native-web reads a row's size in a timer. A filter can move the row to another place before it ends, and FlashList
// throws for a place the shorter list no longer has (journeys (widths), 30 December 2026: «طلبات القبض» in the statement).
test("the orders and the statement ignore the size a row reported from its old place", () => {
  for (const screen of ["screens/Orders.tsx", "screens/Wallet.tsx"]) {
    const text = source(screen);
    assert.equal(text.match(/<FlashList\s/g)?.length, 1, `${screen}: one list`);
    assert.match(text, /<FlashList\s[^>]*?CellRendererComponent=\{listCell\}/, `${screen}: its cell is listCell`);
  }
});

test("the cell forwards only the sizes of the place it was last drawn in, and only the web needs it", () => {
  const cell = source("web/ListCell.tsx");
  assert.match(cell, /if \(committed\.current === onLayout\) onLayout\?\.\(event\);/);
  assert.match(cell, /return \(\) => \{ committed\.current = undefined; \};/, "a row that left reports nothing");
  assert.match(cell, /export const listCell = Platform\.OS === "web" \? WebListCell : undefined;/);
});
