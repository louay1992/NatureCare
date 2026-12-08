// The kit's shadows, one set for both apps, as boxShadow strings tinted with the brand's deep ink (#08341d) or the
// card ink (#1a2c21) so a surface reads as paper on ivory. boxShadow draws the same depth on Android (API 28 and up),
// iOS and the web; the legacy shadowColor/Opacity/Radius/Offset props were ignored in part by Android's elevation, which
// drew a different shadow per platform. Below API 28 (Android 7.0 to 8.1) these shadows are not drawn at all: accepted
// while there are no live users (owner item O-5); there is no elevation fallback.
export const kitShadow = {
  /** A card or a selected pill on the page. */
  card: "0 3px 10px rgba(26,44,33,0.07)",
  /** A surface lifted above the page (a confirm track, a popover). */
  raised: "0 8px 18px rgba(8,52,29,0.14)",
  /** A toast over any screen. */
  toast: "0 8px 18px rgba(8,52,29,0.14)",
  /** The floating bar of unsaved changes. */
  bar: "0 4px 12px rgba(8,52,29,0.16)",
  /** A card in a modal over a scrim (a celebration). */
  modal: "0 14px 28px rgba(8,52,29,0.28)",
  /** A round quick action; `actionQuiet` for the ones that are not the accent. */
  action: "0 3px 8px rgba(8,52,29,0.14)",
  actionQuiet: "0 3px 8px rgba(8,52,29,0.05)",
  /** A footer sitting over scrolled content (it casts upward). */
  footer: "0 -3px 10px rgba(8,52,29,0.06)",
  /** A small pill button on a surface (a store badge). */
  chip: "0 2px 6px rgba(8,52,29,0.06)",
  /** A slider's knob or thumb. */
  knob: "0 2px 4px rgba(8,52,29,0.12)",
} as const;
export type KitShadow = keyof typeof kitShadow;
