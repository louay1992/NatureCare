// Package P7 of the Expo Native UI + Apple fluid-design pass: NatureCare Plus, the rank, the club, goals and support.
// Pure logic (the history clock) is tested directly; the rest pins the shape of the screens (the design.test.ts pattern),
// so a later edit cannot quietly bring back what the audit found.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Programme } from "../src/live/programme.ts";
import { historyClockKey } from "../src/live/plus/historyClock.ts";
import { rewardSectionLayout } from "../src/live/plus/rewardSectionLayout.ts";
import { railEnds, revealScroll } from "../src/live/storefront/railReveal.ts";

const read = (path: string) => readFileSync(new URL(`../src/live/${path}`, import.meta.url), "utf8");

const programme = (lots: Programme["lots"], adjustments: Programme["point_adjustments"] = []): Programme => ({
  available: 0, expiring: 0, debt: 0, goals: [], rewards: [], claims: [], lots, point_adjustments: adjustments,
}) as Programme;

test("PRC-03: the history clock moves with the Damascus day and passed expiries, never with the minute", () => {
  const data = programme([
    { order_id: "a", order_no: 1, earned: 50, remaining: 20, earned_at: "2026-12-01T08:00:00Z", expires_at: "2026-12-08T10:30:00Z" },
    { order_id: "b", order_no: 2, earned: 30, remaining: 0, earned_at: "2026-12-01T08:00:00Z", expires_at: "2026-12-08T09:00:00Z" },
    { order_id: "c", order_no: 3, earned: 30, remaining: 9, earned_at: "2026-12-01T08:00:00Z", expires_at: "2026-12-08T09:00:00Z", reversed_at: "2026-12-02T08:00:00Z" },
  ], [{ id: "adj", points: 15, remaining: 15, reason: "مكافأة", created_at: "2026-12-01T08:00:00Z", expires_at: "2026-12-08T11:00:00Z" } as never]);
  const at = (iso: string) => historyClockKey(data, Date.parse(iso));
  // Minute ticks within one Damascus day with no expiry passing keep the same key.
  assert.equal(at("2026-12-08T08:00:00Z"), at("2026-12-08T08:01:00Z"));
  assert.equal(at("2026-12-08T08:00:00Z"), at("2026-12-08T10:29:00Z"), "a spent lot or a reversed one never moves it");
  // A lot with points left passing its expiry moves it (a new «انتهاء» row appears), and so does an admin grant.
  assert.notEqual(at("2026-12-08T10:29:00Z"), at("2026-12-08T10:31:00Z"));
  assert.notEqual(at("2026-12-08T10:31:00Z"), at("2026-12-08T11:01:00Z"));
  // Damascus midnight (UTC+3) turns the day: «اليوم» becomes «أمس».
  assert.notEqual(at("2026-12-08T20:59:00Z"), at("2026-12-08T21:01:00Z"));
  assert.equal(historyClockKey(null, Date.parse("2026-12-08T08:00:00Z")), "2026-12-08");
});

test("PRC-03: Programme memoises the days on the history clock, not on the minute `now`", () => {
  const src = read("screens/Programme.tsx");
  assert.match(src, /const historyKey = historyClockKey\(data, now\);/);
  assert.match(src, /const historyNow = useMemo\(\(\) => now, \[historyKey\]\);/);
  const days = src.match(/days = useMemo\([\s\S]*?\n\s*\[([^\]]*)\]\)/);
  assert.ok(days, "the days memo exists");
  assert.doesNotMatch(days![1], /\bnow\b/, "its dependencies exclude the minute tick");
  assert.match(days![1], /historyNow/);
});

test("PRC-01/PRC-10/goals-8: reduced motion is read live in the rank, the garden, the Plus tabs and the team bar", () => {
  for (const file of ["rank/RankBadge.tsx", "storefront/ClubGarden.tsx"]) {
    const src = read(file);
    assert.doesNotMatch(src, /useReducedMotion\b(?!Setting)/, `${file} no longer reads Reanimated's start-up hook`);
    assert.match(src, /useReducedMotionSetting\(\)/, `${file} reads the app's live setting`);
  }
  assert.match(read("rank/RankBadge.tsx"), /const reduced = reducedProp \?\? systemReduced;/, "the review gallery can still override it");
  const tabs = read("plus/PlusTabs.tsx");
  assert.doesNotMatch(tabs, /useReducedMotionSetting\(\) && fourTabs/, "three tabs honour it too");
  const track = read("goals/ChallengeParts.tsx").match(/export function TeamTrack[\s\S]*?\n}\n/)![0];
  assert.match(track, /p\.set\(reduced \? value : withTiming/);
  assert.match(track, /\[p, value, reduced\]/);
});

test("PRC-02: the five reward labels share the row before using the rail", () => {
  const tabs = read("plus/PlusTabs.tsx");
  const section = tabs.slice(tabs.indexOf("export function SectionTabs"));
  assert.match(section, /<RtlRail reveal=\{target\}/, "the current tab is revealed at large sizes");
  assert.doesNotMatch(section, /numberOfLines=|ellipsizeMode=|adjustsFontSizeToFit|letterSpacing/, "Arabic stays intact");
  assert.match(tabs, /const SECTION_MAX_SCALE = 1\.6;/);
  assert.match(section, /Math\.ceil\(e\.nativeEvent\.layout\.width\)/, "labels are measured, not only estimated");
  assert.match(section, /\["Arabic", "ArabicBold"\]/, "a selection does not displace its neighbours");
  assert.match(section, /maxFontSizeMultiplier=\{SECTION_MAX_SCALE\}/);
  const widths = [50, 96, 62, 82, 44];
  const labels = widths.map((full, i) => ({ full, compact: i === 1 ? 51 : full }));
  // 390 dp minus the two page insets. The long title cannot fit a fifth but all five fit on one line.
  const phone = rewardSectionLayout(358, labels, 48);
  assert.equal(phone.rail, false);
  assert.equal(phone.wrap, false);
  assert.equal(phone.widths[1] >= 96, true);
  const narrow = rewardSectionLayout(304, labels, 48);
  assert.equal(narrow.rail, false);
  assert.equal(narrow.wrap, true);
  for (const available of [288, 304, 343, 358, 398, 736]) {
    for (const scale of [1, 1.24, 1.6, 1.24 * 1.6]) {
      const scaled = labels.map(({ full, compact }) => ({ full: Math.ceil(full * scale), compact: Math.ceil(compact * scale) }));
      const row = rewardSectionLayout(available, scaled, 48);
      const total = row.widths.reduce((sum, width) => sum + width, 0);
      assert.ok(row.widths.every((w, i) => w >= Math.max(48, row.wrap ? scaled[i].compact : scaled[i].full)));
      assert.ok(row.rail ? total > available : Math.abs(total - available) < 0.01);
      assert.equal(row.rail, scaled.reduce((sum, label) => sum + Math.max(48, label.compact), 0) > available);
    }
  }
});

test("The Plus assistant uses the traced flower, independently of the configurable app logo", () => {
  const tabs = read("plus/PlusTabs.tsx");
  assert.match(tabs, /item\.flower && [\s\S]*<NatureCareFlower [^>]*color=\{c\.heroAccent\}/);
  assert.doesNotMatch(tabs, /LiveBrandMark/);
});

test("PRC-02 review: rail frames come from the labels' reserved widths, measured from the start edge", () => {
  // Five sections laid right to left: each frame is its distance from the rail's right-hand start and its width. A
  // label turning bold, or the content growing, never moves the frames, because every label reserves its bold width.
  assert.deepEqual(railEnds([62, 69, 79, 89, 66]), [
    { end: 0, width: 62 }, { end: 62, width: 69 }, { end: 131, width: 79 }, { end: 210, width: 89 }, { end: 299, width: 66 },
  ]);
  assert.deepEqual(railEnds([]), []);
});

test("PRC-02 review: the chosen section is scrolled clear of the 32 px fades, and only when it is not", () => {
  // The reviewer's 320 px rail with larger text: content 365, viewport 299 (scrollLeft 0..66), at its right-hand start.
  const view = { offset: 66, viewport: 299, content: 365 };
  // «المتجر» at the start is already in view: no scroll.
  assert.equal(revealScroll({ end: 0, width: 62 }, view, 40), null);
  // «استبدالاتي» (x = 365 - 210 - 89 = 66) touches the left edge under the fade: scroll to bring it 40 px clear, bounded.
  assert.equal(revealScroll({ end: 210, width: 89 }, view, 40), 26);
  // «السجل» starts off screen (x = 0): the rail goes to its far end.
  assert.equal(revealScroll({ end: 299, width: 66 }, view, 40), 0);
  // Back to «المتجر» from the far end: the rail returns to its start.
  assert.equal(revealScroll({ end: 0, width: 62 }, { ...view, offset: 0 }, 40), 66);
  // An x frame (FilterRail's onLayout) is honoured too; no scroll when nothing overflows or nothing is measured yet.
  assert.equal(revealScroll({ x: 0, width: 66 }, view, 40), 0);
  assert.equal(revealScroll({ end: 0, width: 62 }, { offset: 0, viewport: 400, content: 365 }, 40), null);
  assert.equal(revealScroll({ end: 0, width: 62 }, { offset: 0, viewport: 0, content: 365 }, 40), null);
});

test("PRC-04/PRC-05: a failed choice says so where she is, and only the acting button spins", () => {
  const src = read("screens/Programme.tsx");
  const preference = src.slice(src.indexOf("async function preference"), src.indexOf("async function redeem"));
  assert.match(preference, /notify\(false\)/);
  assert.match(preference, /toast\.show\(\{ title: "تعذّر حفظ اختياركِ"/);
  assert.match(preference, /if \(inSheet\) setError/, "the sheet keeps its own message; the page banner is for load failures");
  assert.match(preference, /setActing\("preference"\)/);
  assert.match(src.slice(src.indexOf("async function redeem")), /setActing\("redeem"\)/);
  assert.match(src, /redeeming=\{busy && acting === "redeem"\} targeting=\{busy && acting === "preference"\}/);
  const sheet = read("plus/Sheets.tsx");
  const reward = sheet.slice(sheet.indexOf("export function RewardSheet"), sheet.indexOf("export function ClaimSheet"));
  assert.doesNotMatch(reward, /<Button[^>]*loading=\{busy\}/, "no button spins on the shared busy flag");
  assert.match(reward, /title="تأكيد الاستبدال" loading=\{redeeming\} disabled=\{targeting\}/);
  assert.match(reward, /variant="secondary" loading=\{targeting\} disabled=\{redeeming\}/);
});

test("PRC-06: the shared tier card carries the 3 December Plus mark and is ready on layout, not on an image", () => {
  const src = read("storefront/TierCelebration.tsx");
  assert.doesNotMatch(src, /marketer-mark\.png/);
  assert.doesNotMatch(src, />Plus</, "no title-case «Plus» text lockup");
  assert.match(src, /<NatureCareFlower size=\{36\} color=\{p\.gold\} \/>/, "a one-colour gold flower that reads on the green band");
  assert.match(src, /<PlusWord cap=\{14\} halo=\{null\} relief=\{gold\} \/>/);
  assert.match(src, /onLayout=\{\(\) => \{ if \(!laidOut\.current\) \{ laidOut\.current = true; requestAnimationFrame\(onReady\); \} \}\}/);
  assert.doesNotMatch(src, /onLoad=\{onReady\}/);
});

test("PRC-07/PRC-09: the portal drag rubber-bands at its edges and settles with a spring; shadows are boxShadow", () => {
  const portal = read("plus/portal/PlusPortal.tsx");
  const onMove = portal.slice(portal.indexOf("const onMove = "), portal.indexOf("const onRelease = "));
  assert.match(onMove, /rubberClamp\(rawX, b\.minX, b\.maxX/);
  assert.match(onMove, /rubberClamp\(rawY, b\.minY, b\.maxY/);
  assert.doesNotMatch(onMove, /const next = clampPoint/, "no dead stop at the edge");
  const commit = portal.slice(portal.indexOf("function commitDrop"), portal.indexOf("function finishSettle"));
  assert.match(commit, /withSpring\(target\.x, springRelease\(carried\.current\.x \/ 1000/, "the flower's own px/s handed to the spring as px/ms");
  assert.match(portal, /carried\.current = releaseVelocity\(carry\.current, stampOf\(e\)\)/, "measured from where the flower was drawn, not the finger");
  assert.match(portal, /capsule: \{[^}]*boxShadow: "0 3px 8px rgba\(11,26,16,0\.12\)"/);
  assert.doesNotMatch(portal.slice(portal.indexOf("capsule: {")), /elevation: 4/);
  assert.match(read("storefront/GoalVouchers.tsx"), /retired && \{ backgroundColor: c\.surfaceAlt, \.\.\.shadow\.none \}/);
});

test("PRC-11: changing figures use the shared tabular style; the local copies are gone", () => {
  assert.doesNotMatch(read("storefront/ClubParts.tsx"), /export const tabular = /);
  assert.doesNotMatch(read("storefront/GoalVouchers.tsx"), /const tabular = /);
  assert.match(read("rank/RankSheet.tsx"), /<Txt kind="heading" style=\{tabular\}>\{formatQty\(rank\.points\)\}<\/Txt>/);
  assert.match(read("plus/RewardsView.tsx"), /style=\{\[s\.centred, tabular\]\}>\{keepUnit\(pointsCount\(r\.points\)\)\}/);
  assert.match(read("storefront/ClubGarden.tsx"), /style=\{\[styles\.center, tabular\]\}/);
  const level = read("plus/LevelSection.tsx");
  assert.match(level, /<Txt kind="small" tone="soft" style=\{tabular\}>\n\s*\{level\.next/);
});

test("PRC-12/goals-1/4/5/6: data she may copy is selectable, and the share fallback really works", () => {
  assert.match(read("plus/Sheets.tsx"), /<Txt kind="small" selectable>\{claim\.recipient_name\}/);
  const vouchers = read("storefront/GoalVouchers.tsx");
  assert.match(vouchers, /selectable=\{status === "used"\}/);
  assert.equal((vouchers.match(/selectable style=\{codeFace\}/g) ?? []).length, 2, "the code is selectable in the card and in the sheet");
  const story = read("goals/GoalStory.tsx");
  assert.match(story, /<Txt kind="small" style=\{tabular\} selectable accessibilityLabel=/);
  assert.doesNotMatch(story, /<View style=\{s\.quote\} accessible/, "no focusable box blocks the selection");
  assert.equal((read("goals/GoalDetails.tsx").match(/<Txt kind="small" selectable style=\{\[s\.bold, tabular\]\}>طلب رقم/g) ?? []).length, 2);
  assert.match(read("goals/ChallengeParts.tsx"), /selectable=\{selectable\}/);
  assert.equal((read("goals/TeamChallenges.tsx").match(/stacked=\{stacked\}[^/]*selectable \/>/g) ?? []).length, 2);
  assert.doesNotMatch(read("goals/ChallengeCheck.tsx"), /<Fact[^>]*selectable/, "balance previews stay plain");
  for (const [file, count] of [["goals/MyGoals.tsx", 2], ["goals/GoalTools.tsx", 3], ["goals/SupportInbox.tsx", 1]] as const) {
    assert.equal((read(file).match(/tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" selectable/g) ?? []).length, count, file);
  }
});

test("goals-2: a lost follow-up step is said in an attention toast, never as plain success", () => {
  const editor = read("goals/GoalEditor.tsx");
  assert.doesNotMatch(editor, /\.catch\(\(\) => next\)/);
  assert.match(editor, /\.catch\(\(\) => \{ followed = false; return next; \}\)/);
  assert.match(editor, /if \(then && !followed\) \{\n\s*notify\(false\);/);
  assert.match(read("goals/MyGoals.tsx"), /meaning: partial \? "attention" : "done"/);
});

test("goals-3/goals-9: the check sheet leaves before the editor rises; «التالي» moves to the reason", () => {
  const studio = read("goals/ChallengeStudio.tsx");
  assert.match(studio, /const editAfter = useRef<Challenge \| null>\(null\);/);
  assert.match(studio, /onEdit=\{\(\) => \{ editAfter\.current = checking; \}\}/);
  assert.doesNotMatch(studio, /setCheckFor\(null\); setEditor\(\{ existing: checking \}\)/);
  assert.match(read("goals/ChallengeCheck.tsx"), /onPress=\{\(\) => \{ onEdit\(\); close\.current\?\.\(\); \}\}/);
  const editor = read("goals/GoalEditor.tsx");
  assert.match(editor, /submitBehavior="submit" onSubmitEditing=\{\(\) => reasonRef\.current\?\.focus\(\)\}/);
  assert.match(editor, /inputRef=\{reasonRef\}/);
});

test("PRC-13/PRC-14/goals-12: continuous corners on the listed rectangles, press feedback on the settings button", () => {
  const corners: [string, RegExp][] = [
    ["storefront/ClubParts.tsx", /height: size, borderRadius: radius\.md, borderCurve: "continuous"/],
    ["plus/Sheets.tsx", /borderRadius: 12, borderCurve: "continuous", backgroundColor: c\.warningSoft/],
    ["plus/Sheets.tsx", /icon: \{ width: 48, height: 48, borderRadius: 14, borderCurve: "continuous"/],
    ["rank/RankSheet.tsx", /step: \{[^}]*borderCurve: "continuous"/],
    ["storefront/GoalVouchers.tsx", /width: 40, height: 40, borderRadius: corners\.sm, borderCurve: "continuous"/],
    ["plus/RewardsLayoutPreview.tsx", /tile: \{[^}]*borderCurve: "continuous"/],
    ["goals/GoalDeck.tsx", /reward: \{[^}]*borderCurve: "continuous"/],
    ["plus/Summary.tsx", /visit: \{[^}]*borderCurve: "continuous"/],
    ["storefront/ClubGarden.tsx", /scene: \{[^}]*borderCurve: "continuous"/],
    ["goals/MyGoals.tsx", /problem: \{[^}]*borderCurve: "continuous"/],
  ];
  for (const [file, pattern] of corners) assert.match(read(file), pattern, file);
  const level = read("plus/LevelSection.tsx");
  assert.match(level, /\[s\.iconButton, pressTint\(pressed, c\.surfaceAlt\), pressFeedback\(pressed, \{ reduced, opacity: 1 \}\)\]/);
  assert.match(level, /<Settings2 color=\{c\.brand\} size=\{22\} aria-hidden \/>/);
});

test("PRC-02 review: the rail shows a choice after aligning to its start, and a later content change cannot undo it", () => {
  const rail = read("storefront/RtlRail.tsx");
  const align = rail.slice(rail.indexOf("const alignStart = "), rail.indexOf("useEffect(() => () =>"));
  assert.match(align, /if \(pending\.current\) \{ showReveal\(/, "a choice asked for while aligning is shown after it");
  const show = rail.slice(rail.indexOf("const showReveal = "), rail.indexOf("const alignStart = "));
  assert.match(show, /atStart\.current = false;[\s\S]*scrollTo\(\{ x: next, animated \}\)/, "the rail leaves its start before scrolling to the choice");
  const tabs = read("plus/PlusTabs.tsx");
  const sections = tabs.slice(tabs.indexOf("function RailSections"));
  assert.match(sections, /railEnds\(widths\)/, "frames from the reserved widths, never from a stale onLayout x");
  assert.doesNotMatch(sections.slice(0, sections.indexOf("</RtlRail>")), /onLayout=/, "no cached onLayout frames in the rail");
});
