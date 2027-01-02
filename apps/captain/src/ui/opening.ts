// The page of an order on its way out of its number and back into it: what each of its parts does, on the one value that Sheet.tsx moves.
import type { Animated } from "react-native";
import { type Journey, type PageMove } from "@naturecare/ui";
import { CORNER, OUTSIDE, along, arriving, grown, part } from "@naturecare/ui/src/leaf/travel";

/** `gap`: how far the paper of the page under it lies from its own; only for the order that already stands large on the leaf. */
export function openingMove(a: Animated.Value, { hero, dy }: { hero: boolean; dy: number }, gap: number): PageMove {
  const rest = { seen: a.interpolate(along(0, 1, arriving)), y: a.interpolate(along(dy, 0, grown)) };
  const on = (from: number, to: number, start: number, end: number) => a.interpolate(along(from, to, (p) => part(p, start, end)));
  return hero
    ? { words: on(0, 1, 0.45, 0.9), rest, ground: on(0, 1, 0, 0.3), paper: a.interpolate(along(gap, 0)), paperSeen: on(0, 1, 0, 0.35), inside: on(0, 1, 0.3, 0.85), foot: a.interpolate(along(120, 0)) }
    : { words: on(0, 1, 0.55, 0.9), rest, paper: a.interpolate(along(240, 0, grown)), inside: on(0, 1, 0.3, 0.8), foot: a.interpolate(along(120, 0)) };
}

/** The two windows that cut the page to what has opened of it, and the page in them, which stays where it is. At rest they cut nothing. */
export function openingWindows(a: Animated.Value, journey: Journey | null) {
  if (!journey || journey.hero) return { outer: null, inner: null, page: null };
  const go = ({ x, y }: Journey["opening"]["page"]) => ({ transform: [{ translateX: a.interpolate(x) }, { translateY: a.interpolate(y) }] }), cut = { top: -OUTSIDE, left: -OUTSIDE, right: -OUTSIDE, bottom: -OUTSIDE, borderRadius: CORNER };
  return { outer: { ...cut, ...go(journey.opening.outer) }, inner: { top: 0, left: 0, right: 0, bottom: 0, borderRadius: CORNER, ...go(journey.opening.inner) }, page: { top: OUTSIDE, left: OUTSIDE, right: OUTSIDE, bottom: OUTSIDE, ...go(journey.opening.page) } };
}
