// The focus glow of the sign-in and sign-up fields (owner's auth brief, 7 December 2026): while a field holds the
// focus, an ivory-gold frame lights its edge and a shine travels once round the rounded rectangle every 1.65 s, along
// all four sides and through the corners, joining up seamlessly where the lap ends. One field glows at a time; the one
// that loses the focus stops at once and fades in about 140 ms. Pure numbers, shared by both apps (FocusGlow.tsx).

/** Timing in ms: a lap of the shine, the frame appearing, and the frame fading once the focus has gone. */
export const glowTiming = { lap: 1650, appear: 150, fade: 140 } as const;

/** The light: a warm ivory head, the NatureCare gold for the frame and the tail, and a deeper gold line under it that
 *  keeps the edge readable on the ivory card (at least 3:1 against it, WCAG 1.4.11). */
export const glowInk = { light: "#fff0c8", gold: "#d4aa5c", line: "#9a7432" } as const;

/** How far the frame reaches outside the field's own edge, in dp: the gap between fields must leave room for it. */
export const GLOW_REACH = 4;

/** The length of the outline of a w×h rectangle with corners of radius r (clamped to what fits). */
export function roundedPerimeter(width: number, height: number, radius: number): number {
  const w = Math.max(0, width), h = Math.max(0, height);
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  return 2 * (w + h) - (8 - 2 * Math.PI) * r;
}

export type GlowStroke = { dash: [number, number]; lead: number; width: number; opacity: number; tone: "light" | "gold" };

/**
 * The shine as three dashes on the same outline that all end at the head, a comet: a short bright ivory head, a gold
 * body behind it and a long faint tail, so the light tapers smoothly behind the point that leads. Each is one dash and
 * one gap that add up to the whole outline, so shifting them all by the same offset moves the comet round, and an
 * offset of one full outline is the same picture as zero (the lap joins without a jump). `lead` is the dash's own
 * length: the offset that makes it end exactly at the head.
 */
export function glowStrokes(perimeter: number): GlowStroke[] {
  if (!(perimeter > 0)) return [];
  const part = (share: number, low: number, high: number, width: number, opacity: number, tone: GlowStroke["tone"]): GlowStroke => {
    const dash = Math.min(clamp(perimeter * share, low, high), perimeter);
    return { dash: [dash, Math.max(0, perimeter - dash)], lead: dash, width, opacity, tone };
  };
  return [
    part(0.32, 44, 240, 6, 0.34, "gold"),
    part(0.15, 24, 120, 3.8, 0.95, "gold"),
    part(0.06, 12, 40, 4.2, 1, "light"),
  ];
}

/**
 * The dash offset of a stroke at a point of the lap (progress counts laps; 1.25 is a quarter into the second).
 * Negative offsets move a dash forward along the path, so the shine runs the way the outline is drawn.
 */
export function glowOffset(progress: number, perimeter: number, lead: number): number {
  "worklet";
  const lap = progress - Math.floor(progress);
  return lead - lap * perimeter;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
