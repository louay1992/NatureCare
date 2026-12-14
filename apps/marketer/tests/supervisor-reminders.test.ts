// «تذكير» on the supervisor's inbox (supabase/migrations/20261214022100_supervisor_reminders.sql): an item that waits on
// the seller (a pending price, a late order) reminds her at most once every two hours, and carries a follow-up the
// supervisor sets for herself; the server ends both once the item no longer waits. Her own decisions carry neither.
import assert from "node:assert/strict";
import test from "node:test";
import { supervisorClient } from "../src/live/supervisor/client.ts";
import { followUpAttempt, followUpChoices, followUpNext, followUpSaved, followUpView, followUpsToday, inboxResultBelow, inboxResultUnder, reminderView } from "../src/live/supervisor/reminders.ts";
import type { FollowUp, InboxItem, Reminder } from "../src/live/supervisor/data.ts";

// 13 December 2026, 08:00 in Damascus (UTC+3 all year).
const now = Date.parse("2026-12-13T05:00:00Z");
const at = "2026-12-13T04:00:00Z";
const pricing: InboxItem = { kind: "pricing", owner: "marketer", id: "q1", order_id: "o1", order_no: 1042, name: "ريم", at, age_hours: 30 };
const late: InboxItem = { kind: "late_order", owner: "captain", order_id: "o2", order_no: 1043, status: "assigned", name: "سارة", at, age_hours: 60 };
const join: InboxItem = { kind: "join_request", owner: "supervisor", member_id: "m1", name: "نور", phone: "0933", at, age_hours: 2 };
const reminded = (minutesAgo: number, count = 1): Reminder => {
  const sent = now - minutesAgo * 60000;
  return { kind: "pricing", ref_id: "q1", count, at: new Date(sent).toISOString(), next_at: new Date(sent + 2 * 3600000).toISOString() };
};
const follow = (dueAt: string, state: FollowUp["state"] = "waiting"): FollowUp =>
  ({ id: "f1", kind: "late_order", ref_id: "o2", due_at: dueAt, created_at: at, fired_at: state === "due" ? dueAt : null, state });

test("a waiting item reminds its seller once every two hours; her own decisions carry no reminder", () => {
  assert.equal(reminderView(join, now), null);
  assert.deepEqual(reminderView(pricing, now), { canRemind: true, line: "" });
  const soon = reminderView({ ...pricing, reminder: reminded(30) }, now);
  assert.equal(soon?.canRemind, false, "reminded half an hour ago");
  assert.match(soon?.line ?? "", /^ذكّرتِها .+ · التذكير التالي بعد \d{1,2}:\d{2}/);
  const again = reminderView({ ...pricing, reminder: reminded(121, 2) }, now);
  assert.deepEqual([again?.canRemind, /مرتين/.test(again?.line ?? ""), /التذكير التالي/.test(again?.line ?? "")], [true, true, false]);
  assert.match(reminderView({ ...pricing, reminder: reminded(200, 4) }, now)?.line ?? "", /4 مرات/);
});

test("the follow-up times are an hour, three hours, and tomorrow at ten in Damascus", () => {
  const choices = followUpChoices(now);
  assert.deepEqual(choices.map((c) => c.key), ["1h", "3h", "tomorrow"]);
  assert.deepEqual(choices.map((c) => c.at), ["2026-12-13T06:00:00.000Z", "2026-12-13T08:00:00.000Z", "2026-12-14T07:00:00.000Z"]);
  // At 23:30 in Damascus «tomorrow» is the next calendar day there, not two days on.
  assert.equal(followUpChoices(Date.parse("2026-12-13T20:30:00Z"))[2].at, "2026-12-14T07:00:00.000Z");
});

test("a follow-up shows when it is due, and «تابعي اليوم» counts those due before the end of her day", () => {
  assert.equal(followUpView(join, now), null);
  assert.deepEqual(followUpView(late, now), { state: "none", id: null, line: "" });
  assert.match(followUpView({ ...late, follow_up: follow("2026-12-13T09:00:00Z") }, now)?.line ?? "", /^موعد متابعتكِ: /);
  assert.equal(followUpView({ ...late, follow_up: follow("2026-12-13T04:30:00Z") }, now)?.state, "due", "its time passed before the server's tick");
  assert.match(followUpView({ ...late, follow_up: follow(at, "due") }, now)?.line ?? "", /^حان موعد متابعتكِ/);
  const inbox: InboxItem[] = [
    { ...late, follow_up: follow(at, "due") },
    { ...pricing, follow_up: { ...follow("2026-12-13T20:59:00Z"), kind: "pricing", ref_id: "q1" } },
    { ...late, order_id: "o3", follow_up: follow("2026-12-13T21:00:00Z") },
    join,
  ];
  assert.equal(followUpsToday(inbox, now), 2, "due, and before midnight in Damascus; tomorrow's waits");
});

test("the client sends a reminder and a follow-up under their own keys, and cancels a follow-up by its id", async () => {
  const calls: [string, unknown][] = [];
  const client = supervisorClient(async <T,>(name: string, args?: Record<string, unknown>) => { calls.push([name, args]); return null as T; });
  await client.remind("k1", "T", "pricing", "q1");
  await client.followUp("k2", "T", "late_order", "o2", "2026-12-14T07:00:00.000Z");
  await client.followUpCancel("f1");
  assert.deepEqual(calls, [
    ["supervisor_remind", { p_request: "k1", p_team: "T", p_kind: "pricing", p_ref: "q1" }],
    ["supervisor_follow_up", { p_request: "k2", p_team: "T", p_kind: "late_order", p_ref: "o2", p_at: "2026-12-14T07:00:00.000Z" }],
    ["supervisor_follow_up_cancel", { p_id: "f1" }],
  ]);
});

test("a «ذكّريني» choice is sent again with its own key and time; another choice, or a time that has come by, is a new request (NC355-78)", () => {
  let n = 0;
  const newKey = () => `k${++n}`;
  const [hour, three] = followUpChoices(now);
  const first = followUpAttempt(undefined, hour, newKey, now);
  assert.deepEqual(first, { key: "k1", at: hour.at });
  // A minute on the choices move with the clock; a retry of the same choice keeps the time it first sent.
  const minuteOn = now + 60000;
  assert.equal(followUpAttempt(first, followUpChoices(minuteOn)[0], newKey, minuteOn), first);
  assert.deepEqual(followUpAttempt(undefined, three, newKey, now), { key: "k2", at: three.at }, "another choice, another key");
  // Once the time it kept is about to come by, the same choice is a new request at a new time.
  const almost = now + 59 * 60000;
  const again = followUpAttempt(first, followUpChoices(almost)[0], newKey, almost);
  assert.deepEqual(again, { key: "k3", at: followUpChoices(almost)[0].at });
});

test("a choice keeps its key only while she retries it in a row; going back to an earlier choice is a new request (NC355-78 round trip)", () => {
  let n = 0;
  const newKey = () => `k${++n}`;
  const [hour, three] = followUpChoices(now);
  const first = followUpNext(null, hour, newKey, now);
  assert.deepEqual(first, { choice: "1h", attempt: { key: "k1", at: hour.at } });
  assert.equal(followUpNext(first, hour, newKey, now).attempt, first.attempt, "a retry in a row keeps its key and time");
  // One hour lost, three hours lost (it replaced one hour), then one hour again: that is a new request, never the
  // first key, which the server would answer with the hour three hours replaced.
  const second = followUpNext(first, three, newKey, now);
  assert.equal(second.attempt.key, "k2");
  assert.deepEqual(followUpNext(second, hour, newKey, now), { choice: "1h", attempt: { key: "k3", at: hour.at } });
});

test("once saved, she reads the time the server saved, never the choice she tapped (NC355-78)", () => {
  const line = followUpSaved(follow("2026-12-13T08:00:00Z"));
  assert.match(line, /^سجّلتُ موعد متابعتكِ: .*11:00/);
  assert.match(line, /«الفريق» ضمن إشعارات التطبيق/);
  assert.doesNotMatch(line, /بعد ساعة|بعد 3 ساعات/);
  assert.equal(followUpSaved(null), "سجّلتُ موعد متابعتكِ، ويصلكِ التذكير في «الفريق» ضمن إشعارات التطبيق.");
});

test("the result of an action shows only on the team it was taken on, under its card or, once the item has left, below the list (NC355-81)", () => {
  // Reminded on team A; the reply may come back before or after she switches to team B: either way it carries A.
  const result = { team: "A", ref: "o2", tone: "success" as const, message: "وصل تذكيركِ إلى سارة." };
  assert.equal(inboxResultUnder(result, "A", "o2"), result, "under the card it was taken on");
  assert.equal(inboxResultUnder(result, "A", "q1"), null, "never under another card");
  assert.equal(inboxResultUnder(result, "B", "o2"), null, "never on another team, even for the same reference");
  assert.equal(inboxResultBelow(result, "A", ["o2", "q1"]), null, "its card is still listed");
  assert.equal(inboxResultBelow(result, "A", ["q1"]), result, "the item left the list: below it, on the same team");
  assert.equal(inboxResultBelow(result, "B", []), null, "not below team B's empty inbox");
  assert.equal(inboxResultBelow(null, "A", []), null);
});
