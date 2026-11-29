// Design tokens of the marketer app. One visual direction: deep green taken from the NatureCare logo,
// warm ivory surfaces and a calm gold accent. Every screen reads from here; no screen defines its own colour.
// Colours measured from the first logo: green #104840, ivory #f8e8c8, gold #e8c890 (the logo itself was replaced on
// 29 Nov 2026 by the gold bag with the green flower; the palette is unchanged).
export const color = {
  brand: "#104840",
  brandDeep: "#102f27",
  brandSoft: "#e5eee5",
  gold: "#c99a4e",
  goldSoft: "#f6ead2",
  goldInk: "#7a5516",
  ivory: "#f7f8f3",
  surface: "#ffffff",
  surfaceAlt: "#edf0e7",
  line: "#e2e7dc",
  lineStrong: "#c6cfc1",
  // Boundary of text fields and other inputs: at least 3:1 against surface and ivory (WCAG 1.4.11).
  fieldLine: "#809475",
  ink: "#17302a",
  inkSoft: "#4d625b",
  inkFaint: "#5f6e68",
  onBrand: "#fffaf0",
  success: "#1f7a4d",
  successSoft: "#dff2e6",
  warning: "#9a5b00",
  warningSoft: "#fdecc8",
  danger: "#a8321f",
  dangerSoft: "#fbe3de",
  info: "#1f5f7a",
  infoSoft: "#dcedf4",
  scrim: "rgba(10,30,26,0.45)",
  // Hero surfaces (carousel, personal cards, balance, customer header, bottom bar, media viewer): a dark band
  // with light text in every theme. In light themes they equal brandDeep/brand/brandSoft/onBrand; the night
  // theme keeps them dark while its brand colour turns light for text on dark surfaces.
  heroFrom: "#102f27",
  heroTo: "#104840",
  heroMuted: "#e5eee5",
  onHero: "#fffaf0",
} as const;
export const font = { regular: "Arabic", bold: "ArabicBold" } as const;
// Sizes are scaled by the system font setting; line heights keep Arabic diacritics from clipping.
export const scale = {
  display: { size: 28, line: 44, weight: "bold" },
  title: { size: 21, line: 34, weight: "bold" },
  heading: { size: 17, line: 28, weight: "bold" },
  body: { size: 15, line: 26, weight: "regular" },
  small: { size: 13, line: 22, weight: "regular" },
  caption: { size: 12, line: 20, weight: "regular" },
} as const;
export type TypeRole = keyof typeof scale;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;
// Android elevation plus the iOS shadow, kept subtle so cards read as paper on ivory.
export const shadow = {
  card: {
    shadowColor: "#1c2b25",
    shadowOpacity: 0.07,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  raised: {
    shadowColor: "#1c2b25",
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
} as const;
// Durations are short; every animation also has a reduced-motion form (see motion.ts).
export const motion = { fast: 140, base: 220, slow: 360 } as const;
// Minimum touch target in dp (Android 48, Apple 44).
export const touch = 48;
