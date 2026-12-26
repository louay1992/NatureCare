import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { rubberband } from "../../../packages/naturecare-ui/src/physics.ts";
import { releaseVelocity, type PointerSample } from "../../../packages/naturecare-ui/src/toss.ts";
import { fold } from "../src/live/storefront/catalogue.ts";
import { ROPE_BEYOND, ROPE_CATCH, ROPE_UP, pullFromTravel, ropeGrab, ropeMove, ropeRelease } from "../src/live/screens/wallet/rope.ts";
import {
  WALLET_RETURN_MS, composerBack, draftKeyFor, draftWorthKeeping, forgetDraft, forgetWallet, readDraft, readWallet, resumeStep,
  walletReturn, writeDraft, writeWallet, type PickupDraft,
} from "../src/live/screens/wallet/memory.ts";

// The money screens after the Apple pass (P5 of the native/Apple plan): the gold weight on the wallet's rope, what the
// wallet keeps while she steps away to a linked receipt, and the pickup composer's way back and its kept draft.
const source = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

// ---- The rope -------------------------------------------------------------------------------------------------------

test("the weight follows the finger 1:1 down to the catch, and gives with Apple's rubber band beyond either bound", () => {
  for (const travel of [0, 1, 18, 60, ROPE_CATCH]) assert.equal(pullFromTravel(travel), travel, "1:1 at " + travel);
  for (const travel of [-1, -12, -60, -200, -2000]) {
    assert.ok(Math.abs(pullFromTravel(travel) - rubberband(travel, ROPE_UP)) < 1e-9, "the kit's rubber band above the rest at " + travel);
    assert.ok(pullFromTravel(travel) > -ROPE_UP, "never further up than the band allows at " + travel);
  }
  for (const beyond of [1, 40, 120, 600, 5000]) {
    const pull = pullFromTravel(ROPE_CATCH + beyond);
    assert.ok(Math.abs(pull - (ROPE_CATCH + rubberband(beyond, ROPE_BEYOND))) < 1e-9, "the kit's rubber band past the catch at " + beyond);
    assert.ok(pull < ROPE_CATCH + ROPE_BEYOND && pull > ROPE_CATCH, "past the catch, short of the band at " + beyond);
  }
  let last = -Infinity;
  for (let travel = -400; travel <= 900; travel += 3) {
    const pull = pullFromTravel(travel);
    assert.ok(pull > last, "monotonic at " + travel);
    last = pull;
  }
  // The old hard stop: pushing up 60 px and 200 px drew the same weight (clamped at −12). Now the second still moves it.
  assert.ok(pullFromTravel(-200) < pullFromTravel(-60) - 3, "pushing further up still moves it a little");
});

test("catching the weight mid-swing or mid-recoil never jumps: the first move continues from what is shown", () => {
  // Caught during the recoil (travel 60), the arrival tug (18), past the catch (150) and above its rest (−30), swinging 17°.
  for (const travel of [60, 18, 150, -30]) {
    const grab = ropeGrab({ travel, hand: 17, dx: 0, dy: 0 });
    const first = ropeMove(grab, { dx: 0, dy: 0, rest: 180, disabled: false });
    assert.equal(first.travel, travel, "no vertical jump at " + travel);
    assert.equal(first.hand, 17, "no sideways jump at " + travel);
    const after = ropeMove(grab, { dx: 0, dy: 10, rest: 180, disabled: false });
    assert.equal(after.travel, travel + 10, "then 10 px of finger is 10 px of travel");
  }
  // A platform that does not reset the gesture at the grant: the distance already moved is not replayed.
  const late = ropeGrab({ travel: 40, hand: -5, dx: 6, dy: 9 });
  assert.deepEqual([ropeMove(late, { dx: 6, dy: 9, rest: 180, disabled: false }).travel, ropeMove(late, { dx: 6, dy: 9, rest: 180, disabled: false }).hand], [40, -5]);
  // Sideways: the angle the finger adds is kept to ±28°.
  assert.equal(ropeMove(ropeGrab({ travel: 0, hand: 20, dx: 0, dy: 0 }), { dx: 400, dy: 0, rest: 180, disabled: false }).hand, 28);
  assert.equal(ropeMove(ropeGrab({ travel: 0, hand: -20, dx: 0, dy: 0 }), { dx: -400, dy: 0, rest: 180, disabled: false }).hand, -28);
});

test("the weight is armed exactly at the catch, never while pickups are off", () => {
  const grab = ropeGrab({ travel: 0, hand: 0, dx: 0, dy: 0 });
  assert.equal(ropeMove(grab, { dx: 0, dy: ROPE_CATCH - 1, rest: 180, disabled: false }).armed, false);
  assert.equal(ropeMove(grab, { dx: 0, dy: ROPE_CATCH, rest: 180, disabled: false }).armed, true);
  assert.equal(ropeMove(grab, { dx: 0, dy: ROPE_CATCH + 80, rest: 180, disabled: true }).armed, false);
});

test("a release is judged by where the throw is heading, with a sheet's quick deceleration", () => {
  // Let go past the catch, still or drifting: it opens.
  assert.equal(ropeRelease({ travel: 130, vy: 0, disabled: false }), true);
  assert.equal(ropeRelease({ travel: ROPE_CATCH, vy: -0.1, disabled: false }), true, "a slow drift up at the catch is not a «never mind»");
  // A quick upward flick past the catch is the natural «never mind»: the cord recoils.
  assert.equal(ropeRelease({ travel: 130, vy: -0.6, disabled: false }), false);
  assert.equal(ropeRelease({ travel: 113, vy: -0.3, disabled: false }), false);
  // Deep past the catch, a flick that still heads past it opens.
  assert.equal(ropeRelease({ travel: 260, vy: -0.4, disabled: false }), true);
  // Short of the catch: a throw towards it opens (about today's 0.6 px/ms from 45%), a slow drift never does.
  assert.equal(ropeRelease({ travel: 60, vy: 0.6, disabled: false }), true);
  assert.equal(ropeRelease({ travel: 55, vy: 0.13, disabled: false }), false, "0.998 would have opened this; 0.99 does not");
  assert.equal(ropeRelease({ travel: 40, vy: 3, disabled: false }), false, "under 45% of the catch, even a hard flick is a tap's slip");
  assert.equal(ropeRelease({ travel: 300, vy: 0, disabled: true }), false, "never while pickups are off");
});

test("a pull short of the catch, held still and then let go, recoils (the release reads the recent velocity)", () => {
  // QA, 8 December 2026: 80 px, a 250 ms hold, then lift. PanResponder still reported the last move's 0.5 px/ms, which
  // projects past the catch and opened the composer. The card reads the kit's releaseVelocity over its recent moves.
  assert.equal(ropeRelease({ travel: 80, vy: 0.5, disabled: false }), true, "with the stale speed it would open");
  const moves: PointerSample[] = [];
  for (let t = 0; t <= 160; t += 16) moves.push({ t, x: 0, y: t * 0.5 });
  const still = releaseVelocity(moves, 160 + 250);
  assert.equal(ropeRelease({ travel: 80, vy: still.y / 1000, disabled: false }), false, "held still: no throw");
  const moving = releaseVelocity(moves, 170);
  assert.ok(Math.abs(moving.y / 1000 - 0.5) < 0.05, "a pull still moving keeps its speed");
  const card = readFileSync(new URL("../src/live/screens/wallet/BalanceCard.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(card, /onPanResponderRelease: \(_, g\) => release\(g\.vy/, "never the responder's last-move speed");
  assert.match(card, /releaseVelocity\(moves\.current/);
});

test("the weight's arrival is timed: no bouncing spring and no seconds-long swing without a finger", () => {
  const card = readFileSync(new URL("../src/live/screens/wallet/BalanceCard.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(card, /dampingRatio: 0\.[0-7]\b/, "an underdamped spring belongs only to a flick");
  const swing = /const SWING = \{ amplitude: ([\d.]+), decay: ([\d.]+), period: ([\d.]+), end: ([\d.]+) \}/.exec(card);
  assert.ok(swing, "the arrival swing is declared");
  assert.ok(Number(swing[4]) <= 1.25, "one short swing");
  assert.ok(Math.abs(Number(swing[4]) / (Number(swing[3]) / 2) - Math.round(Number(swing[4]) / (Number(swing[3]) / 2))) < 1e-6, "ends on a zero crossing");
});

test("the rope reads the shared physics and the live reduced-motion setting, and draws its shadows with boxShadow", () => {
  const card = source("live/screens/wallet/BalanceCard.tsx");
  assert.doesNotMatch(card, /useReducedMotion\b(?!Setting)/, "RopeTag follows reduced motion live (money-13)");
  assert.match(card, /useReducedMotionSetting\(\)/);
  assert.match(card, /ropeGrab\(/);
  assert.match(card, /ropeMove\(/);
  assert.match(card, /ropeRelease\(/);
  assert.match(card, /springRelease\(/, "the cord's recoil carries the finger's speed with the shared release spring");
  assert.doesNotMatch(card, /shadowOpacity|elevation:/, "money-12: the pin and the weight use shadow.weight");
  assert.match(card, /shadow\.weight/);
  assert.doesNotMatch(card, /Easing\.bezier\(/, "money-14: the shared curves, not a copy");
  assert.match(card, /continuous/, "money-16: the balance card's corners");
  const rope = source("live/screens/wallet/rope.ts");
  assert.match(rope, /"worklet"/, "the mapping runs inside the animated styles");
});

// ---- The wallet's memory ------------------------------------------------------------------------------------------

test("the wallet's place is kept per account, read once on the way back, and never by another account", () => {
  forgetWallet("u1"); forgetWallet("u2");
  assert.equal(readWallet("u1"), undefined);
  const statement = { balance: 5, held: 0, settings: { enabled: true, min: 1 }, entries: [], withdrawals: [] } as never;
  writeWallet("u1", { query: "تحويل", period: "week", filter: "rewards", pickupFilter: "paid", reopen: "other:7", offset: { statement: 420, pickups: 0 }, statement }, 1000);
  const kept = readWallet("u1");
  assert.equal(kept?.query, "تحويل");
  assert.equal(kept?.reopen, "other:7");
  assert.equal(kept?.offset.statement, 420);
  assert.equal(kept?.at, 1000);
  assert.equal(readWallet("u2"), undefined, "another account on the same phone never reads it");
  assert.equal(walletReturn(kept, 1000 + WALLET_RETURN_MS)?.query, "تحويل", "fresh within the window");
  assert.equal(walletReturn(kept, 1001 + WALLET_RETURN_MS), null, "an old memory is a new visit");
  assert.equal(walletReturn(undefined, 1000), null);
  forgetWallet("u1");
  assert.equal(readWallet("u1"), undefined, "forgotten once read");
});

test("Wallet seeds its place from the memory, keeps taps through the keyboard and lets her copy the request's data", () => {
  const wallet = source("live/screens/Wallet.tsx");
  assert.match(wallet, /readWallet\(owner\)/);
  assert.match(wallet, /writeWallet\(owner,/);
  assert.match(wallet, /forgetWallet\(owner\)/);
  assert.match(wallet, /scrollToOffset\(/, "the list goes back to where she was");
  assert.match(wallet, /keyboardShouldPersistTaps="handled"/, "money-05: the first tap on a filtered record opens it");
  assert.match(wallet, /keyboardDismissMode=\{Platform\.OS === "web" \? undefined : "on-drag"\}/, "never on the web, where any scroll would close the keyboard");
  assert.match(wallet, /<Row selectable label="رقم الطلب"/, "money-06");
  assert.match(wallet, /<Row selectable label="رقم التواصل"/, "money-06");
  assert.doesNotMatch(wallet, /Easing\.bezier\(/, "money-14");
  // A search or a period that leaves nothing says so, with the way out; never «لا توجد طلبات قبض» and the rope's
  // first-request invitation while she has requests the search hides.
  assert.match(wallet, /const narrowed = !!query\.trim\(\) \|\| period !== "all"/);
  assert.match(wallet, /title="لا توجد نتائج"/);
  assert.match(wallet, /title: "عرض الكل", onPress: showEverything/);
});

// ---- The pickup composer --------------------------------------------------------------------------------------------

test("Back steps back through the composer and closes only from its first step", () => {
  assert.equal(composerBack("confirm", { needsArea: true, retry: false }), "amount");
  assert.equal(composerBack("amount", { needsArea: true, retry: false }), "delivery");
  assert.equal(composerBack("delivery", { needsArea: true, retry: false }), null);
  assert.equal(composerBack("confirm", { needsArea: false, retry: false }), "amount");
  assert.equal(composerBack("amount", { needsArea: false, retry: false }), null, "no fee, no delivery step");
  assert.equal(composerBack("confirm", { needsArea: true, retry: true }), null, "a request being verified has one step");
});

test("a kept draft resumes on the furthest step it can honestly show", () => {
  const ready = { needsArea: true, retry: false, deliveryReady: true, amountReady: true };
  assert.equal(resumeStep("confirm", ready), "confirm");
  assert.equal(resumeStep("confirm", { ...ready, amountReady: false }), "amount", "the balance moved under her amount");
  assert.equal(resumeStep("amount", { ...ready, deliveryReady: false }), "delivery");
  assert.equal(resumeStep("confirm", { ...ready, needsArea: false, deliveryReady: false }), "confirm", "no delivery step to complete");
  assert.equal(resumeStep("delivery", { ...ready, needsArea: false }), "amount", "a fee switched off since: the first step is the amount");
});

test("the composer's draft is kept per account and per request, and only when she wrote something", () => {
  const key = draftKeyFor("withdrawal.u1");
  assert.notEqual(key, draftKeyFor("withdrawal.u1", "w-9"), "an edit has its own draft");
  assert.notEqual(key, draftKeyFor("withdrawal.u2"), "another account never reads it");
  const defaults = { value: "", area: "a1", province: "pr1", name: "ليلى أحمد", phone: "0933123456", alternatePhone: false, note: "", step: "delivery" } satisfies PickupDraft;
  assert.equal(draftWorthKeeping(defaults, defaults), false, "the form as it opened is not a draft");
  assert.equal(draftWorthKeeping({ ...defaults, step: "amount" }, defaults), false, "moving on without writing anything is not a draft");
  assert.equal(draftWorthKeeping({ ...defaults, value: "50000" }, defaults), true);
  assert.equal(draftWorthKeeping({ ...defaults, note: "بعد الخامسة" }, defaults), true);
  assert.equal(draftWorthKeeping({ ...defaults, name: "سلمى" }, defaults), true);
  assert.equal(draftWorthKeeping({ ...defaults, area: "a2" }, defaults), true);
  assert.equal(draftWorthKeeping({ ...defaults, phone: "0944000111", alternatePhone: true }, defaults), true);
  forgetDraft(key);
  assert.equal(readDraft(key), undefined);
  writeDraft(key, { ...defaults, value: "50000" });
  assert.equal(readDraft(key)?.value, "50000");
  forgetDraft(key);
  assert.equal(readDraft(key), undefined);
});

test("the composer wires Back, the draft, copyable figures and the hero's chips that never cut an amount", () => {
  const form = source("live/screens/WithdrawalForm.tsx");
  assert.match(form, /composerBack\(/);
  assert.match(form, /onBack=\{stepBack\}/, "Android's Back and the browser's Back step back");
  assert.match(form, /registerClose\?\.\(stepBack\)/, "the header's back arrow steps back too");
  assert.match(form, /readDraft\(/);
  assert.match(form, /writeDraft\(/);
  assert.match(form, /forgetDraft\(/);
  // Reopened at once, the restored banner says it: the close's «احتفظنا…» notice leaves instead of covering the title bar.
  assert.match(form, /keptNotice\.id = toasts\.show\(/);
  assert.match(form, /toasts\.dismiss\(keptNotice\.id\)/);
  assert.match(form, /<Row selectable label="رقم التواصل"/, "money-06: the confirm summary");
  const chip = form.slice(form.indexOf("function HeroChip"), form.indexOf("const useStyles"));
  assert.ok(chip.length > 0);
  assert.doesNotMatch(chip, /numberOfLines=\{1\}/, "money-08: the hero's amounts wrap, never «1,250,…»");
  assert.match(form, /stacked=\{stackChips\}/, "money-08: with larger text or a narrow screen the chips become rows");
  const frame = source("live/screens/wallet/ComposerFrame.tsx");
  assert.match(frame, /onBack \?\? onClose/, "the hardware Back asks the form first");
  assert.doesNotMatch(frame, /Easing\.bezier\(0\.(77|23)/, "money-14: EASE_OUT and EASE_IN_OUT come from design/motion");
  assert.match(frame, /borderCurve: "continuous"/, "money-16: the sheet's top corners");
});

// ---- The investment wallet -----------------------------------------------------------------------------------------

test("the deposit area search folds Arabic letter forms, as the wallet's search does (money-18)", () => {
  assert.equal(fold("أبو رمانة"), fold("ابو رمانه"));
  assert.equal(fold("الإسكان"), fold("الاسكان"));
  const deposit = source("live/invest/CashEditor.tsx");
  assert.match(deposit, /fold\(area\.name\)/);
  assert.match(deposit, /fold\(area\.province\)/);
  // The sheet's body is a scroll view already (a virtualised list nested in it would warn and draw everything anyway).
  assert.match(deposit, /matches\.slice\(0, limit\)/, "a long list of areas is drawn a page at a time");
  assert.match(deposit, /const AREA_PAGE = \d+/);
});

test("the cash deposit keeps its unsent form, validates as she leaves a field and leads to the first problem (money-04, money-11)", () => {
  const deposit = source("live/invest/Deposit.tsx");
  assert.match(deposit, /const cashDrafts = new Map</);
  assert.match(deposit, /cashDrafts\.delete\(owner\)/, "cleared once sent or dropped");
  const financial = source("live/screens/wallet/CourierDeposit.tsx");
  for (const entry of [deposit, financial]) assert.match(entry, /<CashEditor fields=/);
  assert.match(financial, /drafts\.delete\(owner\)/);
  const editor = source("live/invest/CashEditor.tsx");
  assert.match(editor, /onBlur=\{\(\) => touch\("name"\)\}/);
  assert.match(editor, /firstCashProblem\(/);
});

test("receipt and review amounts can be copied; figures wrap on the web instead of ending in an ellipsis", () => {
  const parts = source("live/invest/parts.tsx");
  assert.match(parts, /selectable = true/, "money-07: Line's value is copyable by default");
  assert.match(parts, /export \{ tabular \} from "\.\.\/\.\.\/design\/tokens"/, "the shared tabular digits");
  assert.match(parts, /borderCurve: "continuous"/, "money-16");
  for (const file of ["live/invest/parts.tsx", "live/invest/Selected.tsx", "live/invest/Collective.tsx", "live/invest/Statement.tsx"]) {
    const text = source(file);
    for (const match of text.matchAll(/adjustsFontSizeToFit/g)) {
      const line = text.slice(text.lastIndexOf("\n", match.index) + 1, text.indexOf("\n", match.index));
      assert.match(line, /shrink|native/, `${file}: adjustsFontSizeToFit only on the phones (react-native-web ignores it): ${line.trim().slice(0, 80)}`);
    }
  }
  assert.match(source("live/invest/Statement.tsx"), /selectable tone=\{lookTone/, "the entry sheet's amount");
  assert.match(source("live/invest/Transfer.tsx"), /selectable kind="display"/, "the transfer review's amount");
});

test("the statement, deposits and participations are virtualised lists that load more as she reaches the end (money-10)", () => {
  for (const file of ["live/invest/Statement.tsx", "live/invest/Deposit.tsx", "live/invest/Positions.tsx"]) {
    const text = source(file);
    assert.match(text, /<ListPage/, file);
    assert.match(text, /onEndReached=/, file);
  }
  assert.match(source("live/invest/Statement.tsx"), /getItemType=/, "day headers and entries are recycled apart");
  assert.match(source("live/invest/parts.tsx"), /<FlashList/);
});
