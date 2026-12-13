import assert from "node:assert/strict";
import test from "node:test";
import type { HomeFigures } from "../src/live/supervisor/data.ts";
import { emptyMembers, heroAmount, heroTextSize, orderFigures, shownMoney } from "../src/live/supervisor/overview.ts";
import { formatMoney } from "../src/design/format.ts";

const figures: HomeFigures = {
  created_count: 2, created_value: 132500, delivered_count: 3, delivered_value: 215000,
  open_count: 1, expected: 19285, my_share: -412.5, deputy_expected: 0, deputy_share: 0, returned: 412.5, held: 0,
};

test("the three lists retain their independent server counts and no carrier money is assigned to open orders", () => {
  const rows = orderFigures(figures, false);
  assert.deepEqual(rows.map(({ key, count }) => [key, count]), [["created", 2], ["delivered", 3], ["open", 1]]);
  assert.equal(rows[0].note, formatMoney(figures.created_value));
  assert.equal(rows[1].note, formatMoney(figures.delivered_value));
  assert.equal(rows[2].note, "كل الفترات");
});

test("hidden amounts never reach order accessibility notes or a moving counter", () => {
  const rows = orderFigures(figures, true);
  assert.deepEqual(rows.map((r) => r.note), ["••••", "••••", "كل الفترات"]);
  assert.deepEqual(heroAmount(8200, true, 330, 1), { text: "••••", roll: false });
  assert.equal(shownMoney(-3, true), "••••");
});

test("returns can make net negative, so signed, long and enlarged figures use the fitting text", () => {
  assert.deepEqual(heroAmount(figures.my_share, false, 330, 1), { text: formatMoney(-412.5), roll: false });
  assert.equal(heroAmount(12_456_789_012.75, false, 230, 1).roll, false);
  assert.equal(heroAmount(1500, false, 310, 1.6).roll, false);
  assert.equal(heroAmount(1500, false, 310, 1).roll, true);
});

test("the web size also fits long negative balances on a 320-point phone, keeping currency and decimals", () => {
  const long = formatMoney(-128_513_204_891.75);
  const fitted = heroTextSize(long, 256, 31);
  assert.ok(fitted >= 13 && fitted < 22);
  assert.equal(fitted, heroTextSize("-128,513,204,891.75 ل.س", 256, 31));
  assert.equal(heroTextSize(formatMoney(-10), 256, 31), 31);
  assert.equal(heroTextSize(long, 680, 31), 31);
});

const team = { active_members: 0, pending_members: 0 };
const counts = { all: 0, pending: 0, suspended: 0, top: 0, recent: 0, idle: 0 };

test("only a confirmed, empty, unfiltered list invites a new marketer", () => {
  assert.equal(emptyMembers("all", "", counts, team, false), "invite");
  assert.equal(emptyMembers("all", "", undefined, team, false), "refresh");
  assert.equal(emptyMembers("all", "", counts, team, true), "refresh");
  assert.equal(emptyMembers("all", "سارة", counts, team, false), "search");
  assert.equal(emptyMembers("pending", "", counts, team, false), "filters");
  assert.equal(emptyMembers("idle", "", counts, team, false), "filters");
  assert.equal(emptyMembers("all", "", counts, { active_members: 1, pending_members: 0 }, false), "refresh");
  assert.equal(emptyMembers("all", "", counts, { active_members: 0, pending_members: 1 }, false), "refresh");
});

test("pending requests and suspended members each lead to the relevant list", () => {
  const waiting = { ...counts, pending: 1, suspended: 2 };
  assert.equal(emptyMembers("all", "", waiting, team, false), "pending");
  assert.equal(emptyMembers("all", "", { ...counts, suspended: 2 }, team, false), "suspended");
  assert.equal(emptyMembers("all", "هند", waiting, team, false), "search");
});
