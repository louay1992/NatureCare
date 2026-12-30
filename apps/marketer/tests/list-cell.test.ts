import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const src = new URL("../src/", import.meta.url);
const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx"));

// react-native-web reads a row's size in a timer. A search can move the row to another place before it ends, and FlashList
// throws for a place the shorter list no longer has (journeys (widths), 30 December 2026: the search of the statement).
test("every list ignores the size a row reported from its old place", () => {
  const lists = files.map((file) => ({ file, source: readFileSync(new URL(file, src), "utf8") })).filter(({ source }) => source.includes("<FlashList"));
  assert.ok(lists.length >= 9, "the lists are found");
  for (const { file, source } of lists) {
    const drawn = source.match(/<FlashList\s/g)?.length, guarded = source.match(/CellRendererComponent=\{listCell\}/g)?.length;
    assert.equal(guarded, drawn, `${file}: each FlashList takes CellRendererComponent={listCell}`);
  }
});

test("the cell forwards only the sizes of the place it was last drawn in, and only the web needs it", () => {
  const cell = readFileSync(new URL("live/web/ListCell.tsx", src), "utf8");
  assert.match(cell, /if \(committed\.current === onLayout\) onLayout\?\.\(event\);/);
  assert.match(cell, /return \(\) => \{ committed\.current = undefined; \};/, "a row that left reports nothing");
  assert.match(cell, /export const listCell = Platform\.OS === "web" \? WebListCell : undefined;/);
});
