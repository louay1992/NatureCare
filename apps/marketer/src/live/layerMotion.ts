/*
 * How a screen enters and leaves the shell's layer stack, as plain data (Shell turns it into Reanimated builders), so the
 * node tests read the table and the phone and the browser share it (development plan §8, design standard: in
 * right-to-left, forward enters from the left and Back from the right).
 *
 * Entrances, on both platforms, by the move and her «حركة التنقل»:
 *   «انزلاق»  forward from the left, Back from the right;
 *   «صعود»    forward rises; Back leans back from the right;
 *   «توسّع»   forward grows from the card she tapped (a fade that leans left without a tap); Back leans from the right;
 *   «تلاشي»   (the default) a fade that leans 12 px the way she moved, waiting for four fifths of the exit (exitWait),
 *             so two screens never show at once;
 *   a tab or a swap fades. Nothing when the browser already animated the move (the iOS edge swipe).
 * A tab uncovered by a screen leaving over it waits for that exit too (paneUncovered).
 *
 * Exits follow the move on both platforms. Reanimated reads `exiting` from the last props a view had, so when the move
 * changes while a screen is on top (moveCommitsFirst), the shell commits the move before the stack: in the browser with
 * flushSync, on the phone by holding the new stack for one layout effect (a second commit before anything is drawn).
 *
 * Pure, with no React Native import, so tests/apple-shell.test.ts loads it.
 */
export type LayerMode = "fade" | "slide" | "lift" | "expand";
export type LayerMove = { dir: "forward" | "back" | "replace" | "tab" | "none"; system: boolean; origin?: { fx: number; fy: number } };
export type LayerPlatform = "web" | "native";

/** `from`: the opacity the entrance starts at when it is not 0 (over a tab, which hides at once). */
export type LayerEntrance =
  | { kind: "fadeInLeft" | "fadeInRight" | "fadeInUp" | "fadeIn"; duration: number; from?: number }
  | { kind: "leanForward" | "leanBack"; duration: number; delay: number; from?: number }
  | { kind: "expand"; duration: number; origin: { fx: number; fy: number }; from?: number };
export type LayerExit = { kind: "fadeOutRight" | "fadeOutLeft" | "fadeOutDown" | "shrink" | "leanForward" | "leanBack" | "fadeOut"; duration: number };
export type PaneEntrance = "forward" | "back" | "rise" | "expand" | "fade" | "reveal" | "leanBack";

/** How long an entrance waits for the screen leaving above or beside it: four fifths of that exit. The exits fade on the
 *  ease-out curve (owner, 15 December 2026), so by then almost none of the old screen's opacity is left, and the new one,
 *  rising from nothing on an ease-out curve, passes 40 % only once the old one is gone: no frame shows both screens' text (QA, 8 December 2026:
 *  waiting 60 ms of a 110 ms exit, and a tab uncovered at once at 30 %, both showed two screens at once). */
export function exitWait(exit: LayerExit | null): number {
  return exit ? Math.round(exit.duration * 0.8) : 0;
}
/** The lean's wait: four fifths of the lean exit (110 ms). */
export const LEAN_WAIT = 88;

/** The opacity a screen opened over a tab starts at: the tab hides at once (display: none), so from nothing the first
 *  frames were an empty content area (the same reason ScreenTransition's tab fade starts at 30 %). */
export const OVER_TAB_FROM = 0.3;

/** A screen's entrance. `area`: the content area is measured, so «توسّع» can grow from the tapped card. `overTab`: no
 *  screen was on top, so nothing plays an exit (the tab simply hides): the lean starts at once and every forward entrance
 *  starts at OVER_TAB_FROM, with no blank content area between the two (QA, 8 December 2026). */
export function layerEntrance(mode: LayerMode, move: LayerMove, _platform: LayerPlatform, area: boolean, overTab = false): LayerEntrance | null {
  if (move.system) return null;
  if (move.dir === "forward") {
    const from = overTab ? { from: OVER_TAB_FROM } : {};
    if (mode === "slide") return { kind: "fadeInLeft", duration: 240, ...from };
    if (mode === "lift") return { kind: "fadeInUp", duration: 240, ...from };
    if (mode === "expand" && move.origin && area) return { kind: "expand", duration: 260, origin: move.origin, ...from };
    return { kind: "leanForward", duration: 220, delay: overTab ? 0 : LEAN_WAIT, ...from };
  }
  if (move.dir === "back") return mode === "slide" ? { kind: "fadeInRight", duration: 240 } : { kind: "leanBack", duration: 220, delay: LEAN_WAIT };
  return { kind: "fadeIn", duration: 170 };
}

/** The size «توسّع» grows from. */
export const EXPAND_FROM = 0.88;
/** How far from its place a button may stand while its screen arrives, in points: one less than what React Native allows
 *  a finger around a press (Pressability). Its record of the place is the starting one until the entrance ends. */
const PRESS_ROOM = 19;

/** Where «توسّع» starts on the phone: the whole area drawn small around the point she tapped (offsets from its centre, in
 *  points). From EXPAND_FROM at the smallest, and nearer to whole on a large area, so that nothing starts further than
 *  PRESS_ROOM from its place: at 0.88 the far end of a phone's screen started 40 to 80 points away, and a press there in
 *  the first 260 ms was lost at the finger's first move. The browser keeps EXPAND_FROM (it presses what it draws). */
export function expandStart(origin: { fx: number; fy: number }, area: { width: number; height: number }): { x: number; y: number; scale: number } {
  // The points that move the most are at the end furthest from the tap, on each side.
  const reach = Math.max(Math.max(origin.fx, 1 - origin.fx) * area.width, Math.max(origin.fy, 1 - origin.fy) * area.height);
  const scale = Math.max(EXPAND_FROM, 1 - PRESS_ROOM / Math.max(reach, 1));
  return { x: (origin.fx - 0.5) * area.width * (1 - scale), y: (origin.fy - 0.5) * area.height * (1 - scale), scale };
}

/** A screen's exit, shorter than the entrances, the same on the phone and in the browser. */
export function layerExit(mode: LayerMode, move: LayerMove, _platform: LayerPlatform): LayerExit | null {
  if (move.system) return null;
  if (mode === "slide" && move.dir === "forward") return { kind: "fadeOutRight", duration: 160 };
  if (mode === "slide" && move.dir === "back") return { kind: "fadeOutLeft", duration: 160 };
  if (mode === "lift" && move.dir === "back") return { kind: "fadeOutDown", duration: 160 };
  if (mode === "expand" && move.dir === "back") return { kind: "shrink", duration: 160 };
  if (move.dir === "forward") return { kind: "leanForward", duration: 110 };
  if (move.dir === "back") return { kind: "leanBack", duration: 110 };
  return { kind: "fadeOut", duration: 120 };
}

/** The entrance of a tab's screen as it shows again: a fade from another tab, deeper from the left (the products' entry
 *  into its full list), as «حركة التنقل» says; nothing after a browser-animated swipe. Back slides from the right in
 *  «انزلاق»; in the other modes a Back with no screen leaving over the tab (the hardware or browser Back to «الرئيسية»,
 *  «المنتجات» back to its entry) fades from 30 %: the tab it leaves hides at once, and the lean, from nothing, opened on
 *  a blank frame. The lean from the right is for a tab a leaving screen uncovers (paneUncovered). */
export function paneEntrance(mode: LayerMode, move: LayerMove): PaneEntrance | null {
  if (move.system) return null;
  if (move.dir === "back") return mode === "slide" ? "back" : "fade";
  if (move.dir === "forward") return mode === "slide" ? "forward" : mode === "lift" ? "rise" : mode === "expand" ? "expand" : "fade";
  return "fade";
}

/** The entrance of a tab's screen uncovered by a screen leaving over it (Back to the tab, a tab chosen with a screen on
 *  top): as paneEntrance, but waiting for that screen's exit (exitWait). Back leans in from the right in every mode but
 *  «انزلاق» (the leaving screen's lean, mirrored), and a fade starts from nothing ("reveal"), not from 30 % as after a
 *  tab switch, where the old tab disappears at once. */
export function paneUncovered(mode: LayerMode, move: LayerMove): { kind: PaneEntrance; delay: number } | null {
  const kind = paneEntrance(mode, move);
  if (!kind) return null;
  const delay = exitWait(layerExit(mode, move, "web"));
  if (move.dir === "back" && mode !== "slide") return { kind: "leanBack", delay };
  return { kind: kind === "fade" ? "reveal" : kind, delay };
}

/** Whether the move must be committed on its own before the layer stack changes: a screen is on top (`onScreen` layers)
 *  and the move differs from the one it last rendered with, so its exit (read from its last props) would be the old one. */
export function moveCommitsFirst(previous: LayerMove, next: LayerMove, onScreen: number): boolean {
  if (onScreen <= 0) return false;
  return previous.dir !== next.dir || previous.system !== next.system || previous.origin?.fx !== next.origin?.fx || previous.origin?.fy !== next.origin?.fy;
}

/** Whether the shop plays its return from the right as the team space closes (plan 032): only when she closed it as a Back
 *  (`controls.close`: its Back control, «العودة للمتجر», the hardware Back), outside the flip mode, with motion allowed. A
 *  close on the way to something else (a new order, the wallet, rewards, sign-out) leaves the motion to what opens. */
export function teamReturns(move: { closed: boolean; back: boolean; flip: boolean; reduced: boolean }): boolean {
  return move.closed && move.back && !move.flip && !move.reduced;
}
