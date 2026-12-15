import test from "node:test";
import assert from "node:assert/strict";
import type { TeamShowcaseRow } from "../src/live/supervisor/data.ts";
import { showcaseCard, showcaseCards, showcaseSummary } from "../src/live/supervisor/teamShowcasesModel.ts";

const counts = (over: Partial<NonNullable<TeamShowcaseRow["counts"]>> = {}) =>
  ({ live: 0, ready: 0, partial: 0, no_profit: 0, over_ceiling: 0, hidden: 0, ...over });
const store = (revision: number, status: "active" | "paused" = "active") => ({
  id: "s", code: "NC1", status, link: "https://shop.nature-care.net/s/NC1", published_revision: revision,
  published_at: revision ? "2026-12-15T10:00:00Z" : null, display_name: "متجر", photo: null,
});
const row = (id: string, over: Partial<TeamShowcaseRow> = {}): TeamShowcaseRow => ({
  id, name: id, status: "approved", updated_at: null, customers: 0, store: null, counts: null, changes: null, ...over,
});

test("a published showcase with everything priced is the quiet case and opens", () => {
  const card = showcaseCard(row("a", { store: store(2), counts: counts({ live: 12, ready: 12 }), changes: 0 }));
  assert.equal(card.standing, "live");
  assert.equal(card.badge.label, "منشور");
  assert.equal(card.live, 12);
  assert.equal(card.note, "كل ما في مسودتها منشور");
  assert.equal(card.opens, true);
});

test("products withheld for want of a valid profit count both no profit and over the ceiling", () => {
  const card = showcaseCard(row("b", { store: store(1), counts: counts({ live: 3, no_profit: 2, over_ceiling: 1 }), changes: 2 }));
  assert.equal(card.unpublished, 3);
  assert.equal(card.note, "3 منتجات بلا ربح صالح · تغييران لم يُنشرا");
});

test("a draft never published shows nothing live and says so", () => {
  const card = showcaseCard(row("c", { store: store(0), counts: counts({ live: 4, ready: 4 }), changes: 1 }));
  assert.equal(card.standing, "draft");
  assert.equal(card.live, 0);
  assert.equal(card.badge.meaning, "attention");
});

test("a member who never opened her showcase, and a suspended one, do not open", () => {
  assert.equal(showcaseCard(row("d")).opens, false);
  assert.equal(showcaseCard(row("d")).badge.label, "لم تفتح معرضها");
  const suspended = showcaseCard(row("e", { status: "suspended", store: store(1) }));
  assert.equal(suspended.opens, false);
  assert.equal(suspended.standing, "suspended");
});

test("the list puts withheld products first, then drafts, paused, unpublished changes, the quiet ones, then the rest", () => {
  const rows = [
    row("quiet", { store: store(1), counts: counts({ live: 5 }), changes: 0 }),
    row("none"),
    row("changes", { store: store(1), counts: counts({ live: 5 }), changes: 3 }),
    row("paused", { store: store(1, "paused"), counts: counts({ live: 5 }), changes: 0 }),
    row("suspended", { status: "suspended" }),
    row("draft", { store: store(0), counts: counts(), changes: 1 }),
    row("withheld", { store: store(1), counts: counts({ live: 5, no_profit: 1 }), changes: 0 }),
  ];
  assert.deepEqual(showcaseCards(rows).map((c) => c.row.id), ["withheld", "draft", "paused", "changes", "quiet", "none", "suspended"]);
  assert.deepEqual(showcaseSummary(showcaseCards(rows)), { live: 4, waiting: 2, none: 1, total: 7 });
});
