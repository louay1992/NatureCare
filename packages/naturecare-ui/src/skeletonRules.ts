// The loading templates' pure rules, kept apart from React Native (and free of imports) so they can be tested on their own.

/** The shimmer's band: transparent, a soft white peak, transparent (the same white at zero, never «transparent», which is
 *  black at zero and greys the band's edges on some platforms). Brighter on a light surface; on a dark one a white band
 *  any stronger reads as a flashing light, so it stays faint. */
export function skeletonSheen(lightSurface: boolean): [string, string, string] {
  const peak = lightSurface ? 0.55 : 0.07;
  return ["rgba(255,255,255,0)", `rgba(255,255,255,${peak})`, "rgba(255,255,255,0)"];
}

let announced: { label: string; at: number } | null = null;

/** One announcement per wait: several templates of the same region mounting together (a list of cards, a screen and its
 *  parts) are heard once, not once each. */
export function shouldAnnounce(label: string, now: number): boolean {
  if (announced && announced.label === label && now - announced.at < 2000) return false;
  announced = { label, at: now };
  return true;
}
