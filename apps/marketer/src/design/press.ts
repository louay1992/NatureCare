// The visual answer to a touch, on pressIn, for every hand-built Pressable (a row, a tile, an icon button). React Native's
// Pressable draws nothing by itself, so without this a tap shows nothing until its action lands. Pure, so the node tests
// read it: use it in a style function, `style={({ pressed }) => [styles.row, pressFeedback(pressed, { reduced })]}`.
// Reduced motion keeps the dim (it is feedback, not motion) and drops the shrink.
import type { ViewStyle } from "react-native";

export type PressStyle = Pick<ViewStyle, "opacity" | "transform">;

export function pressFeedback(pressed: boolean, opts: { reduced?: boolean; opacity?: number; scale?: number } = {}): PressStyle | null {
  if (!pressed) return null;
  const opacity = opts.opacity ?? 0.8;
  return opts.reduced ? { opacity } : { opacity, transform: [{ scale: opts.scale ?? 0.97 }] };
}

/** A pressed row's tint (a list row, a settings line) in place of a dim, for surfaces where shrinking would look wrong. */
export function pressTint(pressed: boolean, color: string): { backgroundColor: string } | null {
  return pressed ? { backgroundColor: color } : null;
}
