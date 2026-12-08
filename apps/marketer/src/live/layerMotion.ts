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
 * Exits: in the browser they follow the move (the shell commits the move first, with flushSync, so the leaving screen's
 * last props carry it). React Native has no flushSync: the move and the new stack land in one render, so the leaving
 * screen still holds the previous move's exit and a directional one would sometimes leave the wrong way. The phone keeps
 * a short fade in place, and the entrance carries the direction.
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

/** A screen's entrance. `area`: the content area is measured, so «توسّع» can grow from the tapped card. */
export function layerEntrance(mode: LayerMode, move: LayerMove, _platform: LayerPlatform, area: boolean): LayerEntrance | null {
  if (move.system) return null;
  if (move.dir === "forward") {
    if (mode === "slide") return { kind: "fadeInLeft", duration: 240 };
    if (mode === "lift") return { kind: "fadeInUp", duration: 240 };
    if (mode === "expand" && move.origin && area) return { kind: "expand", duration: 260, origin: move.origin };
    return { kind: "leanForward", duration: 220, delay: LEAN_WAIT };
  }
  if (move.dir === "back") return mode === "slide" ? { kind: "fadeInRight", duration: 240 } : { kind: "leanBack", duration: 220, delay: LEAN_WAIT };
  return { kind: "fadeIn", duration: 170 };
}

/** A screen's exit, shorter than the entrances (see the module comment for the phone). */
export function layerExit(mode: LayerMode, move: LayerMove, platform: LayerPlatform): LayerExit | null {
  if (platform === "native") return { kind: "fadeOut", duration: 120 };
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
