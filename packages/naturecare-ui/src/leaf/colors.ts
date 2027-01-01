// The colours the leaf's parts are drawn with. An app that has a whole palette of the design (the captain's four) passes it as
// `theme.leaf`; the others get the nearest of their own theme.
import { useMemo } from "react";
import { useUITheme, type UITheme } from "../theme";

export type LeafColors = {
  dark: boolean;
  /** Which leaf: the green one, its blue twin, or none at all (in full sun a flat ground reads best). */
  art: "leaf" | "coast" | "flat";
  /** The page and every window; a surface on it; a chosen row or the tile of an icon; a piece raised on a tinted ground; `tint` under a finger. */
  bg: string; wash: string; tint: string; paper: string; pressed: string;
  /** A thread; the track of an empty switch and the line over a total; the edge of what he writes in. */
  hair: string; rule: string; field: string;
  text: string; muted: string; primary: string; action: string;
  accent: string; onAccent: string;
  green: string; greenFill: string; red: string; redFill: string; redAction: string; warn: string; warnFill: string; info: string; infoFill: string;
  /** The dark ground of a passing word. */
  navy: string;
  /** The green leaf and what is written on it. */
  leaf: string; deep: string; gold: string; ivory: string; onIvory: string; lit: string; onLit: string;
  /** The bottom bar. */
  bar: string; scrim: string; shadow: string;
};

const from = (t: UITheme): LeafColors => ({
  dark: false, art: "leaf", bg: t.window ?? t.surface, wash: t.surfaceAlt, tint: t.brandSoft, paper: t.window ?? t.surface, pressed: t.brandSoft,
  hair: t.line, rule: t.line, field: t.fieldLine ?? t.inkSoft, text: t.ink, muted: t.inkSoft, primary: t.brand, action: t.brandFill ?? t.brand,
  accent: t.gold, onAccent: t.onGold ?? t.goldInk, green: t.success, greenFill: t.successSoft, red: t.danger, redFill: t.dangerSoft, redAction: t.danger,
  warn: t.warning, warnFill: t.warningSoft, info: t.info, infoFill: t.infoSoft, navy: t.heroFrom,
  leaf: t.heroFrom, deep: t.heroFrom, gold: t.gold, ivory: "#FFFEF7", onIvory: t.heroFrom, lit: t.brandSoft, onLit: t.brand,
  bar: t.window ?? t.surface, scrim: t.scrim, shadow: t.heroFrom,
});

export function useLeaf(): LeafColors {
  const theme = useUITheme();
  return useMemo(() => theme.leaf ?? from(theme), [theme]);
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** A colour of the palette (#RRGGBB), let through. */
export const alpha = (hex: string, a: number) => (hex[0] === "#" && hex.length === 7 ? `rgba(${channels(hex).join(",")},${a})` : hex);
/** `share` of one colour of the palette in another. */
export function mix(a: string, b: string, share: number) {
  const x = channels(a), y = channels(b);
  return "#" + x.map((v, i) => Math.round(v * share + y[i] * (1 - share)).toString(16).padStart(2, "0")).join("");
}

export type LeafTone = "plain" | "good" | "warn" | "bad" | "info";
export function toneOf(c: LeafColors, tone: LeafTone = "plain") {
  return tone === "good" ? { ink: c.green, fill: c.greenFill } : tone === "warn" ? { ink: c.warn, fill: c.warnFill } : tone === "bad" ? { ink: c.red, fill: c.redFill }
    : tone === "info" ? { ink: c.info, fill: c.infoFill } : { ink: c.primary, fill: c.tint };
}

/** What lifts: the chosen part of a switch, a piece of paper on a tinted ground. */
export const lift = (c: LeafColors) => `0px 1px 2px ${alpha(c.shadow, 0.06)}, 0px 10px 24px -10px ${alpha(c.shadow, 0.24)}`;
/** What floats over the page. */
export const float = (c: LeafColors) => `0px 0px 0px 0.5px ${alpha(c.shadow, 0.06)}, 0px 2px 8px ${alpha(c.shadow, 0.08)}, 0px 22px 44px -14px ${alpha(c.shadow, 0.4)}`;
/** The main button: a line of light along its upper edge and its own colour under it. */
export const glow = (ground: string) => `inset 0px 1px 0px rgba(255,255,255,0.22), 0px 12px 22px -12px ${alpha(ground, 0.85)}`;
