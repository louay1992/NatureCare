// Design tokens of the marketer app. One visual direction: deep green taken from the NatureCare logo,
// warm ivory surfaces and a calm gold accent. Every screen reads from here; no screen defines its own colour.
// Colours follow the logo of 29 Nov 2026 (gold bag with a green flower on deep forest green): background
// #04401b to #013015, bag gold #e8c77a, leaf #5aa51e. brand and the hero band are that forest green lifted for
// text contrast; gold is the bag's mid-tone. (The first logo's teal green #104840 was retired with it.)
export const color = {
  brand: "#0f4a2b",
  brandDeep: "#08341d",
  brandSoft: "#e3efe2",
  gold: "#d4aa5c",
  goldSoft: "#f7ecd3",
  goldInk: "#7a5516",
  ivory: "#f7f8f3",
  surface: "#ffffff",
  surfaceAlt: "#ecf0e5",
  line: "#e1e7d9",
  lineStrong: "#c4cfbd",
  // Boundary of text fields and other inputs: at least 3:1 against surface and ivory (WCAG 1.4.11).
  fieldLine: "#7e9473",
  ink: "#14301f",
  inkSoft: "#4a6253",
  inkFaint: "#5c6f62",
  onBrand: "#fffaf0",
  success: "#1f7a4d",
  successSoft: "#dff2e6",
  warning: "#9a5b00",
  warningSoft: "#fdecc8",
  danger: "#a8321f",
  dangerSoft: "#fbe3de",
  info: "#1f5f7a",
  infoSoft: "#dcedf4",
  scrim: "rgba(8,30,18,0.70)",
  // Hero surfaces (carousel, personal cards, balance, customer header, bottom bar, media viewer): a dark band
  // with light text in every theme. In light themes they equal brandDeep/brand/brandSoft/onBrand; the night
  // theme keeps them dark while its brand colour turns light for text on dark surfaces.
  heroFrom: "#08341d",
  heroTo: "#0f4a2b",
  heroMuted: "#e3efe2",
  onHero: "#fffaf0",
  // The accent text and icons on a hero band (the occasion's title on the membership card, its chips' icons): the light
  // gold where it reads, at least 4.5:1 on heroFrom and heroTo in every theme (tests/plus-card-a11y.test.ts).
  heroAccent: "#f7ecd3",
  authGlass: "rgba(10, 26, 17, 0.85)",
} as const;
// wordmark is Playfair Display Bold (SIL OFL, assets/fonts/LICENSE-PlayfairDisplay.txt), only for the Latin
// "NatureCare" name; the Arabic face has no Latin glyphs.
export const font = { regular: "Arabic", bold: "ArabicBold", wordmark: "Wordmark" } as const;
// Sizes are scaled by the system font setting; line heights keep Arabic diacritics from clipping.
export const scale = {
  display: { size: 31, line: 45, weight: "bold" },
  title: { size: 25, line: 36, weight: "bold" },
  heading: { size: 20, line: 30, weight: "bold" },
  body: { size: 16, line: 25, weight: "regular" },
  small: { size: 13, line: 21, weight: "regular" },
  caption: { size: 13, line: 21, weight: "regular" },
} as const;
export type TypeRole = keyof typeof scale;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;
// Android elevation plus the iOS shadow, kept subtle so cards read as paper on ivory.
export const shadow = {
  card: {
    shadowColor: "#1a2c21",
    shadowOpacity: 0.07,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  raised: {
    shadowColor: "#1a2c21",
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
