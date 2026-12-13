// «تصعيد» on the supervisor's inbox (decision 25, supabase/migrations/20261214022000_console_leadership.sql): an item that is
// not her decision (a pending price, a late order) shows who it waits for and can be escalated to the administration
// with a note; the administration's reply comes back on the same item. Her own decisions are never escalated.
import assert from "node:assert/strict";
import test from "node:test";
import { supervisorClient } from "../src/live/supervisor/client.ts";
import { escalationArrived, escalationAttempt, escalationForm, escalationNoteProblem, escalationRef, escalationReplied, escalationView, ESCALATION_NOTE_MAX } from "../src/live/supervisor/escalation.ts";
import type { Escalation, InboxItem } from "../src/live/supervisor/data.ts";

const at = "2026-12-13T08:00:00Z";
const pricing: InboxItem = { kind: "pricing", owner: "marketer", id: "q1", order_id: "o1", order_no: 1042, name: "ريم", at, age_hours: 30 };
const late: InboxItem = { kind: "late_order", owner: "captain", order_id: "o2", order_no: 1043, status: "assigned", name: "سارة", at, age_hours: 60 };
const join: InboxItem = { kind: "join_request", owner: "supervisor", member_id: "m1", name: "نور", phone: "0933", at, age_hours: 2 };
const team: InboxItem = { kind: "team_request", owner: "admin", id: "t1", name: "فريق ٢", at, age_hours: 5 };
const open: Escalation = { id: "e1", kind: "late_order", ref_id: "o2", order_id: "o2", team_id: "T", note: "تأخر كثيراً", created_at: at, closed_at: null, close_note: null };

test("only items that wait for someone else are escalated, each by its own reference", () => {
  assert.equal(escalationRef(pricing), "q1", "a price waits on its edit request");
  assert.equal(escalationRef(late), "o2", "a late order on the order itself");
  assert.equal(escalationRef(join), null, "her own decision");
  assert.equal(escalationRef(team), null, "an additional team already waits for the administration");
  assert.deepEqual(escalationView(join), null);
  assert.deepEqual(escalationView(team), null);
});

test("an item shows who decides, whether it was escalated, and the administration's reply", () => {
  assert.deepEqual(escalationView(pricing), { waitsFor: "بانتظار المسوّقة", state: "none", canEscalate: true, line: "" });
  const sent = escalationView({ ...late, escalation: open });
  assert.equal(sent?.state, "open");
  assert.equal(sent?.canEscalate, false, "one open escalation per item");
  assert.match(sent?.line ?? "", /صعّدتِه إلى الإدارة.*بانتظار ردّها/);
  const answered = escalationView({ ...late, escalation: { ...open, closed_at: at, close_note: "اتصلنا بالكابتن" } });
  assert.deepEqual([answered?.state, answered?.canEscalate], ["answered", true], "a reply closes it; she can escalate again");
  assert.match(answered?.line ?? "", /ردّ الإدارة: اتصلنا بالكابتن/);
  assert.equal(escalationView(late)?.waitsFor, "عند الكابتن والإدارة");
});

test("the note: 3 to 300 characters once spaces are folded, as the server counts them", () => {
  assert.match(escalationNoteProblem("  "), /اكتبي ملاحظة التصعيد/);
  assert.match(escalationNoteProblem("  اب  "), /3 أحرف على الأقل/);
  assert.equal(escalationNoteProblem(" ا   ب "), "", "folded to «ا ب»: three characters, as the server counts");
  assert.equal(escalationNoteProblem("الكابتن لم يتصل"), "");
  assert.equal(escalationNoteProblem("x".repeat(ESCALATION_NOTE_MAX)), "");
  assert.match(escalationNoteProblem("x".repeat(ESCALATION_NOTE_MAX + 1)), /300 حرف/);
});

test("the client sends one escalation under its own key, with the folded note", async () => {
  const calls: [string, unknown][] = [];
  const client = supervisorClient(async <T,>(name: string, args?: Record<string, unknown>) => { calls.push([name, args]); return open as T; });
  const result = await client.escalate("k1", "T", "late_order", "o2", "  الزبونة   تنتظر  ");
  assert.equal(result.id, "e1");
  assert.deepEqual(calls, [["supervisor_escalate", { p_request: "k1", p_team: "T", p_kind: "late_order", p_ref: "o2", p_note: "الزبونة تنتظر" }]]);
});

test("an escalation is sent again under its key only with the same note; an edited note is a new request (NC355-76)", () => {
  let n = 0;
  const newKey = () => `e${++n}`;
  const first = escalationAttempt(null, "ثلاثة أيام  بلا كابتن ", newKey);
  assert.deepEqual(first, { key: "e1", note: "ثلاثة أيام بلا كابتن" });
  assert.equal(escalationAttempt(first, " ثلاثة أيام بلا كابتن", newKey), first, "spacing aside, the same note");
  assert.deepEqual(escalationAttempt(first, "أربعة أيام بلا كابتن", newKey), { key: "e2", note: "أربعة أيام بلا كابتن" });
});

test("when the server says an escalation of the item already reached the administration, the form closes and the item refreshes", () => {
  assert.equal(escalationArrived("سبق تصعيد هذا البند وهو بانتظار ردّ الإدارة، بملاحظة «ثلاثة أيام»"), true);
  assert.equal(escalationArrived("سبق تصعيد هذا البند وهو بانتظار ردّ الإدارة"), true);
  assert.equal(escalationArrived("وصل تصعيدكِ بملاحظته الأولى «ثلاثة أيام»، ولا تُعدَّل بعد إرسالها؛ حدّثي القائمة"), true);
  assert.equal(escalationArrived("البند لم يعد ينتظر؛ حدّثي القائمة"), false);
  assert.equal(escalationArrived("تعذّر الاتصال بالخادم"), false);
});

test("a reply closes or marks only the form it was sent from; a form she opened since, on this team or another, stays as she left it (NC355-81)", () => {
  const a = { ...escalationForm("A", "o2"), note: "ثلاثة أيام بلا كابتن" };
  assert.deepEqual(escalationForm("A", "o2"), { team: "A", ref: "o2", attempt: null, note: "", error: "" });
  assert.equal(escalationReplied(a, "A", "o2", "closed"), null, "sent, or already arrived: the form closes");
  assert.deepEqual(escalationReplied(a, "A", "o2", { error: "تعذّر الاتصال" }), { ...a, error: "تعذّر الاتصال" });
  // She opened team B's form while A's reply was on its way: A's reply never closes it, clears its note or marks it.
  const b = { ...escalationForm("B", "o9"), note: "ملاحظة على فريق آخر" };
  assert.equal(escalationReplied(b, "A", "o2", "closed"), b);
  assert.equal(escalationReplied(b, "A", "o2", { error: "سبق تصعيد هذا البند" }), b);
  const sameRef = escalationForm("B", "o2");
  assert.equal(escalationReplied(sameRef, "A", "o2", "closed"), sameRef, "the team is part of the form");
  assert.equal(escalationReplied(null, "A", "o2", "closed"), null);
});
