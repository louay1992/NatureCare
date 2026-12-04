// The drawing of the «متحرّك وتفاعلي» family, on one 24-unit grid so every icon shares its stroke, corners, perspective
// and detail level (owner's brief §4). Each icon is split into the parts that move on their own: the gear's frame and
// hub, the bell's dome and clapper, the bag's body and handle (or the basket's handles, the box's lid), the eye's lid.
//
// Family rules:
//   - one stroke weight (familyStroke), round caps and joins, corners of about 2 units;
//   - a flat front view, no perspective tricks;
//   - colour logic 60/30/10: the line in the icon's ink and a soft tint of that same ink inside the body and its small
//     details (the gear's hub, the bell's clapper, the bag's leaf, the eye's pupil). An icon at rest is one ink. Gold (the
//     10%) only marks a state: approved colours, a chosen slot, a knob that changed, a new customer, the active tab, an
//     item in the cart, a save that succeeded;
//   - details stay at least 1.5 units apart so they survive 20 dp.
// Path lengths are measured once (Chromium getTotalLength) and written here: react-native-svg 15 ignores pathLength on
// native. A drawn line uses dasharray [L, L + 3] and offset (L + 1.5)·(1 − p), so the round cap leaves no dot at p = 0.
// Pure data (no React Native), so it is checked by the tests.

export const familyStroke = 1.9;
/** The soft tint inside a body, as an opacity of the icon's own ink. */
export const tintOpacity = 0.13;
/** The tint of a bag that carries something. */
export const weightOpacity = 0.26;

const round = (n: number) => Math.round(n * 100) / 100;
const polar = (r: number, degrees: number, c = 12) => {
  const a = (degrees * Math.PI) / 180;
  return `${round(c + r * Math.cos(a))} ${round(c + r * Math.sin(a))}`;
};

/** A gear with soft, wide teeth. `teeth` teeth of half-width `tip`° at radius `outer`, `root`° at radius `inner`. */
export function gearPath(teeth = 8, outer = 9.6, inner = 7.4, tip = 9, root = 14) {
  const step = 360 / teeth;
  const start = -90; // a tooth at the top
  let d = `M${polar(inner, start - root)}`;
  for (let i = 0; i < teeth; i++) {
    const a = start + i * step;
    d += `L${polar(outer, a - tip)}A${outer} ${outer} 0 0 1 ${polar(outer, a + tip)}L${polar(inner, a + root)}`;
    d += `A${inner} ${inner} 0 0 1 ${polar(inner, a + step - root)}`;
  }
  return d + "Z";
}

export const gear = {
  frame: gearPath(),
  hubRadius: 3.1,
  /** The loading path while a save is running: a short arc travelling round the (smaller) hub. */
  loadingRadius: 4.9,
  loadingLength: round(2 * Math.PI * 4.9),
  check: "M9.5 12.3l1.75 1.75 3.3-3.6",
  checkLength: 7.36,
} as const;

export const bell = {
  dome: "M6.2 16.4V11.2a5.8 5.8 0 0 1 11.6 0v5.2l1.5 1.8c.4.5.1 1.2-.6 1.2H5.3c-.7 0-1-.7-.6-1.2l1.5-1.8Z",
  knob: "M12 3.3v2.1",
  clapper: "M10.1 20.4a1.9 1.9 0 0 0 3.8 0Z",
  /** Her own choice: app alerts off. */
  slash: "M4.4 4.2 19.8 19.6",
  slashLength: 21.8,
  /** The phone refuses notifications: a warning mark, not a slash. */
  warning: { cx: 5.4, cy: 18.2, r: 3.7, bar: "M5.4 16.4v2.1", dot: { cx: 5.4, cy: 20.15, r: 0.6 } },
  /** The swing pivot: the knob. */
  origin: "50% 13.75%",
} as const;

type BagDrawing = { body: string; details?: string; handle: string; leaf: string; origin: string; check: string; checkLength: number; outline: number;
  /** A failed order send: a short warning mark in the body (the leaf's place). */
  warning: { bar: string; dot: [number, number] } };
export const bags: Record<"bag" | "basket" | "box", BagDrawing> = {
  bag: {
    body: "M5.4 8.4h13.2c.5 0 .9.4.9.9l-.9 9.9a1.9 1.9 0 0 1-1.9 1.7H7.3a1.9 1.9 0 0 1-1.9-1.7l-.9-9.9c0-.5.4-.9.9-.9Z",
    handle: "M9 8.4V7.1a3 3 0 0 1 6 0v1.3",
    leaf: "M12.2 17.4c-.3-2 .9-3.6 3-3.8.2 2-1 3.6-3 3.8Z",
    origin: "50% 35%",
    check: "M9 14.7l2.1 2.1 4-4.4",
    warning: { bar: "M12 11.6v3.4", dot: [12, 17.6] },
    checkLength: 8.92,
    outline: 50.9,
  },
  basket: {
    body: "M3.8 10h16.4l-1.6 8.7a2 2 0 0 1-2 1.6H7.4a2 2 0 0 1-2-1.6L3.8 10Z",
    // The slats keep to the sides so the leaf in the middle stays clear at 24 dp.
    details: "M7.7 13.2v3.5M16.3 13.2v3.5",
    handle: "M7.2 10l3.2-5.2M16.8 10l-3.2-5.2",
    leaf: "M11.1 17.2c-.2-1.6.7-2.8 2.3-3 .2 1.6-.7 2.8-2.3 3Z",
    origin: "50% 41.7%",
    check: "M9.2 14.9l1.9 1.9 3.7-4",
    warning: { bar: "M12 12.6v2.6", dot: [12, 17.4] },
    checkLength: 8.14,
    outline: 48.85,
  },
  box: {
    body: "M5 10.2h14v8.4a1.8 1.8 0 0 1-1.8 1.8H6.8A1.8 1.8 0 0 1 5 18.6v-8.4Z",
    details: "M10 13.3h4",
    handle: "M4.6 6.4h14.8c.5 0 .9.4.9.9v2.9H3.7V7.3c0-.5.4-.9.9-.9Z",
    leaf: "M11.7 18.6c-.2-1.5.7-2.6 2.2-2.8.2 1.5-.7 2.6-2.2 2.8Z",
    // The lid is hinged on its right edge.
    origin: "84.6% 42.5%",
    check: "M9.4 15.6l1.8 1.8 3.5-3.8",
    warning: { bar: "M12 14.8v2.1", dot: [12, 18.7] },
    checkLength: 7.71,
    outline: 46.86,
  },
};

export const eye = {
  outline: "M2.6 12c1.9-3.8 5.3-6.2 9.4-6.2s7.5 2.4 9.4 6.2c-1.9 3.8-5.3 6.2-9.4 6.2S4.5 15.8 2.6 12Z",
  pupil: { cx: 12, cy: 12, r: 2.8 },
  slash: "M4.6 4.4 19.6 19.4",
  slashLength: 21.2,
} as const;

/** strokeDasharray and the hidden offset of a line drawn by dash (no round-cap dot before it starts). */
export const dash = (length: number) => ({ array: `${length} ${length + 3}`, hidden: length + 1.5 });
