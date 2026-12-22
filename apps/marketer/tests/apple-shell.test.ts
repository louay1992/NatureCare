// P1 of the Apple / Expo Native UI pass: the shell, the sign-in pages and navigation (plan section 5).
// Pure logic is loaded directly; the screens are read as source, the pattern design.test.ts uses.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { exitWait, LEAN_WAIT, layerEntrance, layerExit, moveCommitsFirst, paneEntrance, paneUncovered, teamReturns, type LayerMode, type LayerMove } from "../src/live/layerMotion.ts";
import { visibleProblems } from "../src/live/authDrafts.ts";
import { endedInline } from "../src/live/web/enteringCleanup.ts";
import { registerProblems } from "../src/live/model.ts";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const modes: LayerMode[] = ["fade", "slide", "lift", "expand"];
const dirs: LayerMove["dir"][] = ["forward", "back", "replace", "tab", "none"];
const origin = { fx: 0.3, fy: 0.6 };

// ---- SA-5: one directional table for the phone and the browser ----

/** The browser's table as Shell had it before this pass (the one web-navigation.cjs pins): it must not change. */
function webBefore(mode: LayerMode, move: LayerMove, area: boolean) {
  if (move.system) return null;
  if (move.dir === "forward") {
    if (mode === "slide") return { kind: "fadeInLeft", duration: 240 };
    if (mode === "lift") return { kind: "fadeInUp", duration: 240 };
    if (mode === "expand" && move.origin && area) return { kind: "expand", duration: 260, origin: move.origin };
  }
  if (move.dir === "back" && mode === "slide") return { kind: "fadeInRight", duration: 240 };
  // The lean waits for most of the lean exit (QA, 8 December 2026: at 60 ms both screens showed at once).
  if (move.dir === "forward") return { kind: "leanForward", duration: 220, delay: 88 };
  if (move.dir === "back") return { kind: "leanBack", duration: 220, delay: 88 };
  return { kind: "fadeIn", duration: 170 };
}
function webExitBefore(mode: LayerMode, move: LayerMove) {
  if (move.system) return null;
  if (mode === "slide" && move.dir === "forward") return { kind: "fadeOutRight", duration: 160 };
  if (mode === "slide" && move.dir === "back") return { kind: "fadeOutLeft", duration: 160 };
  if (mode === "lift" && move.dir === "back") return { kind: "fadeOutDown", duration: 160 };
  if (mode === "expand" && move.dir === "back") return { kind: "shrink", duration: 160 };
  if (move.dir === "forward") return { kind: "leanForward", duration: 110 };
  if (move.dir === "back") return { kind: "leanBack", duration: 110 };
  return { kind: "fadeOut", duration: 120 };
}

test("the browser keeps exactly the entrances and exits it had", () => {
  for (const mode of modes) for (const dir of dirs) for (const system of [false, true]) for (const withOrigin of [false, true]) for (const area of [false, true]) {
    const move: LayerMove = { dir, system, ...(withOrigin ? { origin } : {}) };
    assert.deepEqual(layerEntrance(mode, move, "web", area), webBefore(mode, move, area), `${mode} ${dir} system=${system}`);
    assert.deepEqual(layerExit(mode, move, "web"), webExitBefore(mode, move), `${mode} ${dir} system=${system}`);
  }
});

test("on the phone a screen enters the way she moved: forward from the left, Back from the right (RTL)", () => {
  const forward: LayerMove = { dir: "forward", system: false };
  const back: LayerMove = { dir: "back", system: false };
  // «انزلاق»: it used to slide in from the left whatever the direction, so Back also came from the left.
  assert.equal(layerEntrance("slide", forward, "native", true)?.kind, "fadeInLeft");
  assert.equal(layerEntrance("slide", back, "native", true)?.kind, "fadeInRight");
  // «تلاشي» (the default) leans the same way; «صعود» rises; a tab or a swap fades.
  assert.equal(layerEntrance("fade", forward, "native", true)?.kind, "leanForward");
  assert.equal(layerEntrance("fade", back, "native", true)?.kind, "leanBack");
  assert.equal(layerEntrance("lift", forward, "native", true)?.kind, "fadeInUp");
  assert.equal(layerEntrance("fade", { dir: "tab", system: false }, "native", true)?.kind, "fadeIn");
  // «توسّع» grows from the card she tapped, as in the browser.
  assert.deepEqual(layerEntrance("expand", { ...forward, origin }, "native", true), { kind: "expand", duration: 260, origin });
  // The same table as the browser for every move the phone makes (the phone has no browser-animated swipe).
  for (const mode of modes) for (const dir of dirs) for (const area of [false, true]) {
    const move: LayerMove = { dir, system: false, origin };
    assert.deepEqual(layerEntrance(mode, move, "native", area), layerEntrance(mode, move, "web", area));
  }
});

test("a screen opened over a tab enters at once: nothing leaves, so nothing is waited for", () => {
  const forward: LayerMove = { dir: "forward", system: false };
  for (const platform of ["web", "native"] as const) {
    // The tab hides at once, so the screen starts at 30 % rather than from nothing: no blank frame between the two (QA,
    // 8 December 2026), in every «حركة التنقل».
    assert.deepEqual(layerEntrance("fade", forward, platform, true, true), { kind: "leanForward", duration: 220, delay: 0, from: 0.3 });
    assert.deepEqual(layerEntrance("slide", forward, platform, true, true), { kind: "fadeInLeft", duration: 240, from: 0.3 });
    assert.deepEqual(layerEntrance("lift", forward, platform, true, true), { kind: "fadeInUp", duration: 240, from: 0.3 });
    assert.deepEqual(layerEntrance("expand", { ...forward, origin }, platform, true, true), { kind: "expand", duration: 260, origin, from: 0.3 });
    // Back and swaps never come from over a tab this way.
    assert.equal(layerEntrance("fade", { dir: "back", system: false }, platform, true, true)?.from, undefined);
    // Over another screen it still waits for that screen's exit.
    assert.deepEqual(layerEntrance("fade", forward, platform, true, false), { kind: "leanForward", duration: 220, delay: LEAN_WAIT });
  }
});

test("on the phone the leaving screen leaves the way she moved, with the browser's table", () => {
  // Forward pushes it out to the right, Back to the left (RTL), «صعود» sinks back, «توسّع» shrinks away; the shell commits
  // the move on its own before the stack changes (moveCommitsFirst), so the leaving screen's last props carry it.
  assert.deepEqual(layerExit("slide", { dir: "forward", system: false }, "native"), { kind: "fadeOutRight", duration: 160 });
  assert.deepEqual(layerExit("slide", { dir: "back", system: false }, "native"), { kind: "fadeOutLeft", duration: 160 });
  assert.equal(layerExit("fade", { dir: "forward", system: false }, "native")?.kind, "leanForward");
  assert.equal(layerExit("fade", { dir: "back", system: false }, "native")?.kind, "leanBack");
  assert.equal(layerExit("lift", { dir: "back", system: false }, "native")?.kind, "fadeOutDown");
  assert.equal(layerExit("expand", { dir: "back", system: false }, "native")?.kind, "shrink");
  for (const mode of modes) for (const dir of dirs) {
    const move: LayerMove = { dir, system: false, origin };
    assert.deepEqual(layerExit(mode, move, "native"), layerExit(mode, move, "web"), `${mode} ${dir}`);
  }
});

test("a change of direction over a screen on top is committed before the stack changes, on both platforms", () => {
  const forward: LayerMove = { dir: "forward", system: false };
  const back: LayerMove = { dir: "back", system: false };
  // A screen is on top and she now goes the other way: the leaving screen must first re-render with the new exit.
  assert.equal(moveCommitsFirst(forward, back, 1), true);
  assert.equal(moveCommitsFirst({ dir: "none", system: false }, { dir: "tab", system: false }, 2), true);
  // The same move again, or nothing on top to leave: no extra commit.
  assert.equal(moveCommitsFirst(back, { dir: "back", system: false }, 2), false);
  assert.equal(moveCommitsFirst(forward, back, 0), false);
  // «توسّع» from another card is a different move (its exit is the same, but its entrance reads the new origin).
  assert.equal(moveCommitsFirst({ ...forward, origin }, { ...forward, origin: { fx: 0.1, fy: 0.1 } }, 1), true);
  assert.equal(moveCommitsFirst({ ...forward, origin }, { ...forward, origin: { ...origin } }, 1), false);
  // The iOS edge swipe (the browser animated it) is a different move from a tapped Back.
  assert.equal(moveCommitsFirst(back, { dir: "back", system: true }, 1), true);
});

test("a tab shown again enters the way she moved, on both platforms", () => {
  assert.equal(paneEntrance("slide", { dir: "back", system: false }), "back");
  assert.equal(paneEntrance("slide", { dir: "forward", system: false }), "forward");
  assert.equal(paneEntrance("lift", { dir: "forward", system: false }), "rise");
  assert.equal(paneEntrance("expand", { dir: "forward", system: false }), "expand");
  // A Back with no screen leaving over the tab (the hardware or browser Back to «الرئيسية», «المنتجات» back to its
  // entry): the tab it leaves hides at once, so the lean, from nothing, would open on a blank frame. It fades from 30 %,
  // as a tab switch does; the lean from the right is for a tab uncovered by a leaving screen (paneUncovered, below).
  assert.equal(paneEntrance("fade", { dir: "back", system: false }), "fade", "nothing leaves: no blank first frame");
  assert.equal(paneEntrance("fade", { dir: "tab", system: false }), "fade");
  const pane = read("live/TabPane.tsx");
  assert.equal(paneEntrance("lift", { dir: "back", system: false }), "fade");
  assert.equal(paneEntrance("expand", { dir: "back", system: false }), "fade");
  assert.match(pane, /kind === "leanBack" \? 220 : 240/, "the back lean takes the layer lean's 220 ms");
  assert.equal(paneEntrance("slide", { dir: "back", system: true }), null, "the browser already animated the swipe");
  assert.match(pane, /<ScreenTransition/);
  assert.doesNotMatch(pane, /if \(Platform\.OS !== "web"\) return/, "the phone no longer skips the entrance");
  const shell = read("live/Shell.tsx");
  assert.match(shell, /layerEntrance\(/);
  assert.match(shell, /layerExit\(/);
  assert.doesNotMatch(shell, /SlideInLeft|ZoomIn/, "the phone's direction-blind entrances are gone");
});

test("a tab uncovered by a screen leaving over it waits for that exit, so no frame shows both screens", () => {
  const back: LayerMove = { dir: "back", system: false };
  // The leaving screen fades on the same ease-out as entrances (owner's decision, 15 December 2026): the entrance starts
  // once it is four fifths through, when almost none of its opacity is left (QA, 8 December 2026: the tab used to start
  // at once at 30 % under the full-opacity screen still leaving over it).
  assert.equal(exitWait({ kind: "leanBack", duration: 110 }), 88);
  assert.equal(exitWait({ kind: "fadeOutLeft", duration: 160 }), 128);
  assert.equal(exitWait(null), 0);
  assert.equal(LEAN_WAIT, exitWait(layerExit("fade", back, "web")));
  assert.deepEqual(paneUncovered("fade", back), { kind: "leanBack", delay: 88 }, "from the right and from nothing, not from 30 % as after a tab switch");
  assert.deepEqual(paneUncovered("slide", back), { kind: "back", delay: 128 });
  assert.deepEqual(paneUncovered("lift", back), { kind: "leanBack", delay: 128 });
  assert.deepEqual(paneUncovered("expand", back), { kind: "leanBack", delay: 128 });
  // A tab chosen while a screen is on top: that screen fades out, the tab fades in after it.
  assert.deepEqual(paneUncovered("fade", { dir: "tab", system: false }), { kind: "reveal", delay: 96 });
  // The iOS edge swipe already animated the move: nothing plays, nothing waits.
  assert.equal(paneUncovered("fade", { dir: "back", system: true }), null);
  for (const mode of modes) for (const dir of dirs) {
    const move: LayerMove = { dir, system: false };
    const uncovered = paneUncovered(mode, move);
    const exit = layerExit(mode, move, "web");
    assert.ok(uncovered && exit && uncovered.delay >= exit.duration * 0.75 && uncovered.delay < exit.duration, `${mode} ${dir}`);
  }
});

test("a finished inline entrance is taken off its element, so a leaving screen's cards do not fade in again", () => {
  // Reanimated's named entrance (FadeIn) on the wallet's balance card, ended: taken off.
  assert.equal(endedInline({ animationName: "FadeIn", target: { style: { animationName: "FadeIn" } } as unknown as EventTarget }), true);
  // One of several inline animations.
  assert.equal(endedInline({ animationName: "FadeIn", target: { style: { animationName: "FadeOut, FadeIn" } } as unknown as EventTarget }), true);
  // A class-based animation (react-native-web's StyleSheet, the kit's ScreenTransition) has no inline name: left alone.
  assert.equal(endedInline({ animationName: "r-abc", target: { style: { animationName: "" } } as unknown as EventTarget }), false);
  // Reanimated's exit copy cleans itself up.
  assert.equal(endedInline({ animationName: "FadeOutLeft", target: { style: { animationName: "FadeOutLeft" }, isDummy: true } as unknown as EventTarget }), false);
  assert.equal(endedInline({ animationName: "FadeIn", target: null }), false);
  const app = read("live/App.tsx");
  assert.match(app, /installEnteringCleanup\(\);/);
});

// ---- SA-11: a field speaks when she leaves it, not while she types and not before she has been there ----

test("a field's problem shows once she has left it with something typed, and every problem after a submit", () => {
  const form = { name: "س", phone: "0912", province: "", password: "short", confirm: "", code: "AB" };
  const problems = registerProblems(form);
  assert.deepEqual(visibleProblems(problems, form, [], false), {}, "nothing before she leaves a field");
  // She typed a short name and moved on: its line shows; the phone she is still typing stays quiet.
  assert.deepEqual(visibleProblems(problems, form, ["name"], false), { name: problems.name });
  // Passing through an empty field says nothing (the province chips have no blur at all).
  assert.deepEqual(visibleProblems(problems, { ...form, code: "" }, ["code"], false), {});
  assert.deepEqual(visibleProblems(problems, form, ["name", "phone", "password"], false),
    { name: problems.name, phone: problems.phone, password: problems.password });
  // «إنشاء الحساب» shows everything at once, as before.
  assert.deepEqual(visibleProblems(problems, form, [], true), problems);
  // A fixed field drops its line at once.
  const fixed = { ...form, name: "سلمى محمد" };
  assert.equal(visibleProblems(registerProblems(fixed), fixed, ["name"], false).name, undefined);
});

// ---- Source checks ----

test("Return moves to the next field on sign-up and on the new-password page (SA-3)", () => {
  const register = read("live/RegisterScreen.tsx");
  // name → phone → password (the province chips are skipped) → confirm → code, which submits.
  for (const [from, to] of [["name", "phone"], ["phone", "password"], ["password", "confirm"], ["confirm", "code"]]) {
    const line = register.split("\n").findIndex((text) => text.includes(`inputs.current.${from} = input`));
    assert.ok(line >= 0, from);
    const field = register.split("\n").slice(line, line + 3).join("\n");
    assert.match(field, /returnKeyType="next"/, from);
    assert.match(field, new RegExp(`onSubmitEditing=\\{\\(\\) => inputs\\.current\\.${to}\\?\\.focus\\(\\)\\}`), `${from} → ${to}`);
  }
  assert.match(register, /returnKeyType="go" onSubmitEditing=\{send\}/);
  const change = read("live/AuthScreen.tsx").split("export function ChangePasswordScreen")[1];
  assert.match(change, /returnKeyType="next"/);
  assert.match(change, /confirmInput\.current\?\.focus\(\)/);
  assert.match(change, /returnKeyType="go"/);
});

test("a field's problem waits until she leaves it (SA-11)", () => {
  const register = read("live/RegisterScreen.tsx");
  assert.match(register, /visibleProblems\(/);
  for (const key of ["name", "phone", "password", "confirm", "code"]) assert.match(register, new RegExp(`onBlur=\\{left\\("${key}"\\)\\}`), key);
  const login = read("live/AuthScreen.tsx").split("type Waiting")[0];
  assert.match(login, /onBlur=\{\(\) => setPhoneLeft\(true\)\}/);
});

test("a refused sign-in is felt as well as seen (SA-15)", () => {
  const login = read("live/AuthScreen.tsx").split("type Waiting")[0];
  assert.match(login, /const notify = useNotify\(\);/);
  const effect = login.slice(login.indexOf("useEffect(() => {"), login.indexOf("}, [error, offset, notify]);"));
  assert.match(effect, /notify\(false\);/);
});

test("the page turn under reduced motion is a short cross-fade, and the page takes touches as soon as it turns in (SA-6)", () => {
  const pages = read("live/AuthPages.tsx");
  assert.match(pages, /<Landing key=\{page\} testID="auth-page" ms=\{160\} play=\{reduced\} gentle>/);
  const reveal = pages.slice(pages.indexOf("function reveal("), pages.indexOf("function flip("));
  assert.match(reveal, /setTurning\(false\)/, "touch comes back when the new page starts turning in");
});

test("reduced motion is read live in every P1 screen, never once at start-up", () => {
  for (const file of ["live/AuthPages.tsx", "live/RegisterScreen.tsx", "live/AuthScreen.tsx", "live/AuthFrame.tsx", "live/AuthAction.tsx", "live/AccessGate.tsx",
    "live/GoogleSignup.tsx", "live/Shell.tsx", "live/TabPane.tsx", "live/parts.tsx", "live/App.tsx", "live/updates/Updates.tsx", "diagnostics.tsx",
    "live/storefront/BottomNav.tsx", "live/storefront/OfflineBanner.tsx", "live/screens/OrderMissing.tsx"]) {
    const source = read(file);
    const reanimated = source.match(/import [^;]*from "react-native-reanimated";/g)?.join("\n") ?? "";
    assert.doesNotMatch(reanimated, /\buseReducedMotion\b/, file);
  }
});

test("changing counts keep their width as they change (SA-10)", () => {
  const parts = read("live/parts.tsx");
  assert.match(parts, /<Txt kind="heading" numeric[^>]*>\{value\}<\/Txt>/, "the stepper's quantity");
  assert.match(parts, /<Txt kind="caption" tone="onBrand" numeric[^>]*>\{count\}<\/Txt>/, "the cart badge");
  assert.match(read("live/Shell.tsx"), /<Txt kind="small" tone="brand" numeric>\{cartCount\}<\/Txt>/, "the cart screen's count");
  assert.match(read("live/updates/Updates.tsx"), /<Txt kind="small" tone="brand" numeric>تنزيل التحديث/, "the download percentage");
});

test("the update notice answers a press at once (SA-13)", () => {
  const updates = read("live/updates/Updates.tsx");
  const notice = updates.slice(updates.indexOf("export function UpdateNotice"));
  assert.match(notice, /pressFeedback\(pressed, \{ reduced, scale: 0\.98 \}\)/);
});

test("a supervisor's home draws its frame at once and loads in place (SA-14)", () => {
  const app = read("live/App.tsx");
  const leader = app.slice(app.indexOf("function LeaderShop("), app.indexOf("const leaderColumn"));
  assert.doesNotMatch(leader, /<BrandLoading/, "no full-screen waiting mark that hides sign-out and the entries");
  assert.match(leader, /<CatalogSkeleton/);
  assert.match(leader, /title="تسجيل الخروج"/);
});

test("an order that is still loading is shaped like an order, not a spinner (SA-7)", () => {
  const missing = read("live/screens/OrderMissing.tsx");
  assert.doesNotMatch(missing, /ActivityIndicator/);
  assert.match(missing, /<Skeleton/);
  assert.match(missing, /accessibilityLabel="جارٍ تحميل الطلب"/);
});

test("only her Back out of the team space plays the shop's return", () => {
  const closed = { closed: true, back: true, flip: false, reduced: false };
  assert.equal(teamReturns(closed), true, "controls.close: the shop comes back from the right");
  assert.equal(teamReturns({ ...closed, back: false }), false, "newOrder, walletLinks, openRewards, onInvalid: no return");
  assert.equal(teamReturns({ ...closed, flip: true }), false, "the flip mode keeps its own turn");
  assert.equal(teamReturns({ ...closed, reduced: true }), false);
  assert.equal(teamReturns({ ...closed, closed: false }), false, "opening the team space");
  const shell = read("live/Shell.tsx");
  assert.match(shell, /const closeTeamBack = useCallback\(\(\) => closeTeam\(\{ back: true \}\), \[closeTeam\]\);/);
  assert.equal(shell.split("closeTeam({ back: true })").length - 1, 1, "close is the only Back");
  assert.match(shell, /close: closeTeamBack, onInvalid: closeTeam, newOrder: \(\) => \{ closeTeam\(\); newOrder\(\); \},/);
  assert.match(shell, /pickups: \(\) => \{ closeTeam\(\); void run/);
  assert.match(shell, /\? \(\) => \{ closeTeam\(\); push\(\{ k: "personalShop" \}\); \}/);
  assert.match(shell, /\? \(\) => \{ closeTeam\(\); openInvestFromHome\(\); \}/);
  assert.match(shell, /openRewards: \(\) => \{ closeTeam\(\); openProgrammeFromHome/);
});

test("leaving the team space and closing a member's panel come back from the right", () => {
  const flip = read("live/storefront/useTeamFlip.ts");
  assert.match(flip, /export function useTeamReturn\(flip: boolean, team: boolean, asBackRef: \{ current: boolean \}\)/);
  assert.match(flip, /teamReturns\(\{ closed, back: asBackRef\.current, flip, reduced \}\)/);
  // Named as a ref, the compiler accepts writing it in the effect: no lint rule switched off around it.
  assert.doesNotMatch(flip, /eslint-disable/);
  assert.match(flip, /withTiming\(0, \{ easing: KIT_EASE_OUT, duration: duration\.screen \}\)/);
  assert.match(read("live/Shell.tsx"), /const teamReturn = useTeamReturn\(flip, inTeam, teamBack\);/);
  const shop = read("live/Shell.tsx");
  assert.match(shop, /<View collapsable=\{false\} style=\{inTeam \? parkedGallery : styles.flex\} \{\.\.\.\(inTeam && parkedProps\)\}>\s*<Animated.View ref=\{rootView\}[^>]*flip && face, !flip && teamReturn/);
  assert.doesNotMatch(shop, /<Animated.View ref=\{rootView\}[^>]*parkedGallery/, "animation cannot override the hidden storefront's opacity");
  const member = read("live/supervisor/MemberScreen.tsx");
  assert.match(member, /<ScreenTransition kind=\{nest\.closed \? "back" : "forward"\} transitionKey=\{nest\.closed \? `\$\{panel\}:\$\{nest\.back\}` : panel\}>/);
  assert.match(member, /<ScreenTransition kind="back" transitionKey=\{nest\.back\} initial=\{false\} style=\{\{ display: nested && hasHistory \? "none" : "flex" \}\}>/);
});

// ---- Performance plan, PR 2: the background sync is the shared scheduler, never the old 30 s full reload ----

test("the shell has no 30 s staggered poll; its cycles are the sync scheduler", () => {
  const shell = read("live/Shell.tsx");
  assert.ok(!/staggeredPoll\(/.test(shell), "no staggeredPoll in Shell.tsx");
  assert.ok(!/30000|30_000/.test(shell.slice(shell.indexOf("const syncWorkspace"), shell.indexOf("// Back: the phone's button"))));
  assert.ok(!/setInterval\(retry, 12000\)/.test(shell), "the send confirmation backs off instead of a fixed 12 s");
  // The 15 s offline probe gave way to the connection events (sync-events.test.ts, owner, 19 December 2026).
  const cycles = shell.match(/createSyncScheduler\(\{ \.\.\.(SYNC_INTERVAL|OFFLINE_PROBE|SEND_CONFIRMATION),/g) ?? [];
  assert.deepEqual(cycles.map((c) => c.split("...")[1].replace(",", "")).sort(), ["SEND_CONFIRMATION", "SYNC_INTERVAL"]);
  // The safety cycle is light.
  const cycle = shell.slice(shell.indexOf("const cycle = createSyncScheduler("), shell.indexOf("}, [check]);"));
  assert.ok(cycle.includes("syncRef.current()"));
  assert.match(shell, /const refresh = useCallback\(\(request[^]*?syncWorkspace\(\{ light: true,/);
  assert.match(shell, /const syncLight = useCallback\(\(request[^]*?refresh\(\{ light: true, \.\.\.request \}\)/);
  // The team space closes with a light reload.
  assert.match(shell, /setTeamRequested\(false\);\n\s*void reload\(\{ keepSnapshot: true, background: true, light: true \}\)/);
});
