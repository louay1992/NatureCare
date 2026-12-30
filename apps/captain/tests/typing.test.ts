// What he writes in a search stands in the field at once. What is found follows when the phone has a moment: with forty orders in the list,
// a letter that waited for all of them lost the next ones on a slow phone.
import assert from "node:assert/strict";
import { test } from "node:test";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";

function search() {
  const p = phone(), { React } = p, drawn: string[] = [];
  let write: (text: string) => void = () => {}, clear: () => void = () => {};
  function Written({ value, onChangeText }: { value: string; onChangeText: (text: string) => void }) { write = onChangeText; drawn.push("field " + value); return null; }
  p.native.TextInput = Written;
  type Search = { label: string; value: string; onChange: (text: string) => void };
  const { SearchField } = p.kit() as unknown as { SearchField: (props: Search) => null };
  const Page = () => {
    const [query, setQuery] = React.useState("");
    clear = () => setQuery("");
    drawn.push("found " + query);
    return React.createElement(SearchField, { label: "ابحث", value: query, onChange: setQuery });
  };
  p.show(React.createElement(Page));
  drawn.length = 0;
  return { drawn, write: (text: string) => p.act(() => write(text)), clear: () => p.act(() => clear()) };
}

test("a letter stands in the search before what it finds is drawn", () => {
  const { drawn, write } = search();
  write("ل");
  assert.equal(drawn[0], "field ل");
  assert.ok(drawn.includes("found ل"));
  assert.equal(drawn.at(-1), "field ل");
});

test("a search emptied from outside empties the field", () => {
  const { drawn, write, clear } = search();
  write("ليلى");
  clear();
  assert.equal(drawn.at(-1), "field ");
});
