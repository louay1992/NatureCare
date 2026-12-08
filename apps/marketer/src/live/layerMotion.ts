/*
 * How a screen enters and leaves the shell's layer stack, as plain data (Shell turns it into Reanimated builders), so the
 * node tests read the table and the phone and the browser share it (development plan §8, design standard: in
 * right-to-left, forward enters from the left and Back from the right).
 *
 * Entrances, on both platforms, by the move and her «حركة التنقل»:
 *   «انزلاق»  forward from the left, Back from the right;
 *   «صعود»    forward rises; Back leans back from the right;
 *   «توسّع»   forward grows from the card she tapped (a fade that leans left without a tap); Back leans from the right;
 *   «تلاشي»   (the default) a fade that leans 12 px the way she moved, waiting for most of the exit, so two screens never
 *             show at half opacity together;
 *   a tab or a swap fades. Nothing when the browser already animated the move (the iOS edge swipe).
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

export type LayerEntrance =
  | { kind: "fadeInLeft" | "fadeInRight" | "fadeInUp" | "fadeIn"; duration: number }
  | { kind: "leanForward" | "leanBack"; duration: number; delay: number }
  | { kind: "expand"; duration: number; origin: { fx: number; fy: number } };
export type LayerExit = { kind: "fadeOutRight" | "fadeOutLeft" | "fadeOutDown" | "shrink" | "leanForward" | "leanBack" | "fadeOut"; duration: number };
export type PaneEntrance = "forward" | "back" | "rise" | "expand" | "fade";

/** How long the entering screen waits for the leaving one (exit 110 ms in the browser, 120 ms on the phone): it passes
 *  40 % opacity only once the old one is gone. */
export const LEAN_WAIT = 60;

/** A screen's entrance. `area`: the content area is measured, so «توسّع» can grow from the tapped card. `overTab`: no
 *  screen was on top, so nothing plays an exit (the tab simply hides) and the lean starts at once, with no blank content
 *  area between the two (QA, 8 December 2026). */
export function layerEntrance(mode: LayerMode, move: LayerMove, _platform: LayerPlatform, area: boolean, overTab = false): LayerEntrance | null {
  if (move.system) return null;
  if (move.dir === "forward") {
    if (mode === "slide") return { kind: "fadeInLeft", duration: 240 };
    if (mode === "lift") return { kind: "fadeInUp", duration: 240 };
    if (mode === "expand" && move.origin && area) return { kind: "expand", duration: 260, origin: move.origin };
    return { kind: "leanForward", duration: 220, delay: overTab ? 0 : LEAN_WAIT };
  }
  if (move.dir === "back") return mode === "slide" ? { kind: "fadeInRight", duration: 240 } : { kind: "leanBack", duration: 220, delay: LEAN_WAIT };
  return { kind: "fadeIn", duration: 170 };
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

/** The entrance of a tab's screen as it shows again: a fade from another tab, Back from the right, deeper from the left
 *  (the products' entry into its full list), as «حركة التنقل» says; nothing after a browser-animated swipe. */
export function paneEntrance(mode: LayerMode, move: LayerMove): PaneEntrance | null {
  if (move.system) return null;
  if (move.dir === "back") return mode === "slide" ? "back" : "fade";
  if (move.dir === "forward") return mode === "slide" ? "forward" : mode === "lift" ? "rise" : mode === "expand" ? "expand" : "fade";
  return "fade";
}

/** Whether the move must be committed on its own before the layer stack changes: a screen is on top (`onScreen` layers)
 *  and the move differs from the one it last rendered with, so its exit (read from its last props) would be the old one. */
export function moveCommitsFirst(previous: LayerMove, next: LayerMove, onScreen: number): boolean {
  if (onScreen <= 0) return false;
  return previous.dir !== next.dir || previous.system !== next.system || previous.origin?.fx !== next.origin?.fx || previous.origin?.fy !== next.origin?.fy;
}
