import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_PLACE, focusPlace, noticePlace, openingPlace, readPlace } from "../src/live/plus/place.ts";

test("the nearest reward section is restored after reopening Plus", () => {
  const saved = readPlace({ tab: "rewards", section: "next" });
  assert.deepEqual(openingPlace(undefined, saved), { tab: "rewards", section: "next" });
  assert.deepEqual(focusPlace({ tab: "goals" }, saved), { tab: "goals", section: "next" });
  assert.deepEqual(openingPlace({ tab: "rewards" }, saved), DEFAULT_PLACE);
});

test("the moved level entry still accepts saved state and an incoming tier notice", () => {
  const level = { tab: "rewards", section: "level" };
  assert.deepEqual(openingPlace(undefined, readPlace(level)), level);

  const nearest = readPlace({ tab: "rewards", section: "next" });
  const levelNotice = noticePlace({ kind: "points", title: "أزهر مستوى جديد" });
  assert.deepEqual(openingPlace(levelNotice, nearest), level);
  assert.deepEqual(openingPlace(undefined, nearest), { tab: "rewards", section: "next" }, "a notice is not persisted as the selected section");
});
