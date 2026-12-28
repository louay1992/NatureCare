// The leader's «أهدافي» (review NC355-113/114/115): personal goals open on their own, whether or not team challenges are
// open; her «إخفاء المبالغ» and the wallet lock mask them; and the profit wording says what the figure is made of.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { leaderDestinations, leaderMasked, metricHelp, metricLabel } from "../src/live/goals/leaderGoals.ts";

const src = (path: string) => readFileSync(new URL("../src/live/" + path, import.meta.url), "utf8");
const app = src("App.tsx"), home = src("goals/LeaderHome.tsx"), supervisorApp = src("supervisor/SupervisorApp.tsx"),
  card = src("goals/GoalCard.tsx"), editor = src("goals/GoalEditor.tsx"), details = src("goals/GoalDetails.tsx"), mine = src("goals/MyGoals.tsx"),
  entry = src("supervisor/SupervisorEntry.web.tsx");

test("NC355-113: each of the four switches opens only what is on, and the shop is always there", () => {
  assert.deepEqual(leaderDestinations({ challenge: false, goals: false }), [], "neither: the shop alone, no home around it");
  assert.deepEqual(leaderDestinations({ challenge: true, goals: false }), ["challenge", "shop"]);
  assert.deepEqual(leaderDestinations({ challenge: false, goals: true }), ["goals", "shop"]);
  assert.deepEqual(leaderDestinations({ challenge: true, goals: true }), ["challenge", "goals", "shop"]);
  assert.match(app, /goalsHome = useResource\("goals", owner, loadGoalsHome\)/, "the leader reads whether personal goals are on");
  assert.match(app, /leaderDestinations\(\{ challenge: !!sponsor, goals: goalsOn \}\)/);
  assert.match(home, /destinations\.map/, "the home draws only the destinations it is given");
  assert.doesNotMatch(home, /const DESTINATIONS: TabItem/, "no fixed list of three");
});

test("NC355-114: her «إخفاء المبالغ» and the wallet lock each mask her goals, in the supervisor app and outside it", () => {
  assert.deepEqual([leaderMasked(false, false), leaderMasked(true, false), leaderMasked(false, true), leaderMasked(true, true)], [false, true, true, true]);
  assert.doesNotMatch(home, /hidden=\{false\}/, "never forced visible");
  assert.match(home, /<MyGoals leader seller=\{seller\} owner=\{owner\} hidden=\{hidden\}/);
  assert.match(app, /const masked = leaderMasked\(hidden \?\? hideAmounts, walletLock\)/, "the supervisor app's preference wins over the leader's own");
  assert.match(app, /<LeaderHome [^>]*hidden=\{masked\}/);
  assert.doesNotMatch(supervisorApp, /leader\(hidden\)|openLeader/);
  assert.match(src("Shell.tsx"), /<ProgrammeScreen [^\n]*hidden=\{prefsRead !== prefKey \|\| prefs\.hideAmounts \|\| protection\.locks\.wallet\}/);
  assert.match(src("Shell.tsx"), /<MonthlyActivityRoute [^\n]*\s+hidden=\{prefsRead !== prefKey \|\| prefs\.hideAmounts \|\| protection\.locks\.wallet\}/);
  assert.match(src("Shell.tsx"), /setHideAmounts=\{prefsRead === prefKey \? /, "privacy can't be overwritten while the saved preference is arriving");
  assert.match(src("screens/Programme.tsx"), /<MyGoals owner=\{owner\} hidden=\{hidden\}[\s\S]*leader=\{supervisor\} seller=\{supervisor\}/);
  assert.match(entry, /<screens\.SupervisorApp \{\.\.\.props\}/);
  assert.match(card, /accessibilityLabel=\{hidden && money \? "المبلغ المحقق مخفي"/, "the spoken label hides the amount too");
});

test("NC355-115: the figure says it holds her own sales and her team share, on the card, in details and in the editor", () => {
  assert.equal(metricLabel({ metric: "profit" }), "ربح مؤكد");
  assert.equal(metricLabel({ metric: "profit" }, true), "حصتكِ من أرباح فريقكِ المؤكدة");
  assert.equal(metricLabel({ metric: "profit" }, true, true), "ربحكِ المؤكد من مبيعاتكِ وحصتكِ من فريقكِ");
  assert.equal(metricLabel({ metric: "orders" }, true, true), "طلبات مسلَّمة");
  assert.equal(metricHelp("profit", true, true), "يُحسب من ربح مبيعاتكِ باسمكِ ومن حصتكِ من أرباح فريقكِ المؤكدة بعد التسليم، ويُخصم منه ما يُرجَع.");
  assert.equal(metricHelp("orders", true, true), "يُحسب كل طلب سُلِّم داخل الفترة من مبيعاتكِ باسمكِ ومن طلبات فريقكِ، والطلب المرتجع لا يُحسب.");
  assert.equal(metricHelp("profit", true), "يُحسب من حصتكِ من أرباح فريقكِ المؤكدة بعد التسليم، ويُخصم منه ما يُرجَع.");
  assert.equal(metricHelp("orders"), "يُحسب كل طلب سُلِّم داخل الفترة، والطلب المرتجع لا يُحسب.");
  for (const [name, text] of [["GoalCard", card], ["GoalDetails", details]] as const) assert.match(text, /metricLabel\(goal, leader, seller\)/, name);
  assert.match(editor, /metricHelp\(draft\.metric, leader, seller\)/);
  assert.match(mine, /seller=\{seller\}/);
});
