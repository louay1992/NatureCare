import type { Preferences } from "../domain/preferences";
import type { LeafColors } from "../../../../packages/naturecare-ui/src/leaf/colors";

interface Palette {
  name: string;
  dark: boolean;
  /** The leaf's picture: the green one, its blue twin, or a flat ground. */
  art: LeafColors["art"];
  /** The page, every window, and the inside of a field he writes in. */
  bg: string;
  /** A surface on the page: a card, a panel, an option not chosen. It has no outline: its ground tells it apart. */
  card: string;
  /** A chosen row, a quiet button, the tile under an icon. */
  soft: string;
  /** A piece raised on a tinted ground: the chosen part of a segment, a small button on a card. */
  paper: string;
  /** `soft` under a finger. */
  pressed: string;
  /** The outline of a surface. The design has none, and keeps its pixel so nothing moves where a chosen one has an edge. */
  border: string;
  /** A thread inside one surface, and the track of a filling bar. */
  hair: string;
  /** An empty switch, a rule over a total, the line of a journey, the handle of a window. */
  rule: string;
  /** The edge of what he writes in, and of an empty box or circle he may choose: at least 3:1 on every ground. */
  field: string;
  text: string;
  muted: string;
  primary: string;
  /** The ground of a filled button or of what is chosen, under white. */
  action: string;
  accent: string;
  onAccent: string;
  navy: string;
  headerText: string;
  green: string;
  successFill: string;
  red: string;
  dangerFill: string;
  /** The ground of a filled button of danger, under white. */
  dangerAction: string;
  warning: string;
  warningFill: string;
  info: string;
  infoFill: string;
  /** The green leaf at the head of the main pages: its ground, the gold of its counts, its ivory button, its lit count. */
  leaf: string;
  /** The dark under the leaf: the shade its paper throws on it, the glass that holds what he touches there. */
  deep: string;
  gold: string;
  ivory: string;
  onIvory: string;
  lit: string;
  onLit: string;
  /** The bottom bar, which floats over the page. */
  bar: string;
  /** What dims the page behind a window. */
  scrim: string;
  /** The ink of a shadow, only under what floats. */
  shadow: string;
}

// The approved design of 29 December 2026 (docs/design/captain-redesign on branch claude/captain-redesign): white paper,
// pale green surfaces without outlines, the green of the leaf in the logo, and gold only for what waits for him.
// Status colours have four meanings only: info (new, in delivery), success (delivered), warning (needs follow-up) and
// danger (cancelled, returned). tests/design.test.ts holds the contrast of every pair.
export const palettes: Record<Preferences["theme"], Palette> = {
  sun: {
    name: "وضوح تحت الشمس",
    dark: false,
    art: "flat",
    bg: "#FFFFFF",
    card: "#E9EFF1",
    soft: "#D3E4EC",
    paper: "#FFFFFF",
    pressed: "#C2D6E0",
    border: "transparent",
    hair: "#A9B7BD",
    rule: "#4E626C",
    field: "#334E5A",
    text: "#061B24",
    muted: "#263A44",
    primary: "#073F59",
    action: "#003348",
    accent: "#F4B884",
    onAccent: "#301A07",
    navy: "#062B3D",
    headerText: "#FFFFFF",
    green: "#035731",
    successFill: "#DFF8EA",
    red: "#8B1610",
    dangerFill: "#FFECEB",
    dangerAction: "#87150F",
    warning: "#693400",
    warningFill: "#FFF1D6",
    info: "#003F60",
    infoFill: "#E4F1FF",
    leaf: "#062B3D",
    deep: "#08161F",
    gold: "#FFDDBD",
    ivory: "#FFFEF7",
    onIvory: "#062B3D",
    lit: "#F4B884",
    onLit: "#301A07",
    bar: "#FFFFFF",
    scrim: "rgba(4,16,26,0.6)",
    shadow: "#061B24",
  },
  cedar: {
    name: "أخضر NatureCare",
    dark: false,
    art: "leaf",
    bg: "#FFFFFF",
    card: "#ECF5E6",
    soft: "#DCEFD2",
    paper: "#FFFFFF",
    pressed: "#CAE4C4",
    border: "transparent",
    hair: "#DFE9DA",
    rule: "#C3D3BF",
    field: "#728A7A",
    text: "#0A2614",
    muted: "#4F6457",
    primary: "#0B6B32",
    action: "#0E7A3A",
    accent: "#E9BE62",
    onAccent: "#2B1D00",
    navy: "#073A1C",
    headerText: "#D8E8DC",
    green: "#0B6B32",
    successFill: "#DDF1D3",
    red: "#B3261E",
    dangerFill: "#FCE9E5",
    dangerAction: "#B3261E",
    warning: "#855000",
    warningFill: "#FFF0CF",
    info: "#145E87",
    infoFill: "#E0EFF8",
    leaf: "#0A4A24",
    deep: "#04301A",
    gold: "#FFE3A1",
    ivory: "#FFFEF7",
    onIvory: "#0A3F1F",
    lit: "#C5EC83",
    onLit: "#0A3315",
    bar: "#FFFFFF",
    scrim: "rgba(4,30,14,0.44)",
    shadow: "#073A1C",
  },
  coast: {
    name: "أزرق الساحل",
    dark: false,
    art: "coast",
    bg: "#FDFEFF",
    card: "#EEF5F8",
    soft: "#DBEAF2",
    paper: "#FFFFFF",
    pressed: "#CBDDE6",
    border: "transparent",
    hair: "#D3E1E9",
    rule: "#AFC5D0",
    field: "#6E8796",
    text: "#132F3C",
    muted: "#46606E",
    primary: "#1B5268",
    action: "#1F5870",
    accent: "#EDB592",
    onAccent: "#3F2318",
    navy: "#143D50",
    headerText: "#E1EDF3",
    green: "#18734E",
    successFill: "#E3F3E7",
    red: "#A33130",
    dangerFill: "#FBE9E6",
    dangerAction: "#A33130",
    warning: "#79511A",
    warningFill: "#FBF0D8",
    info: "#2B5C86",
    infoFill: "#E1ECF6",
    leaf: "#143D50",
    deep: "#04303A",
    gold: "#FFD9C2",
    ivory: "#FFFEF7",
    onIvory: "#143D50",
    lit: "#BFE3EE",
    onLit: "#0D3140",
    bar: "#FDFEFF",
    scrim: "rgba(3,26,36,0.46)",
    shadow: "#143242",
  },
  night: {
    name: "ليل عميق",
    dark: true,
    art: "leaf",
    bg: "#0A120D",
    card: "#141F18",
    soft: "#1F3627",
    paper: "#22332A",
    pressed: "#2F4735",
    border: "transparent",
    hair: "#2A3D31",
    rule: "#40594C",
    field: "#6F8A7B",
    text: "#EEF3EC",
    muted: "#A9BAB0",
    primary: "#A6DDB6",
    action: "#2A7A4F",
    accent: "#E2BD73",
    onAccent: "#1D1405",
    navy: "#0F2A1C",
    headerText: "#CFE3D6",
    green: "#8ADBA8",
    successFill: "#17382A",
    red: "#FF9B8C",
    dangerFill: "#3A1D19",
    dangerAction: "#B8473A",
    warning: "#F0C670",
    warningFill: "#36290F",
    info: "#8CC8E6",
    infoFill: "#15303D",
    leaf: "#0A2A17",
    deep: "#010503",
    gold: "#FFE3A1",
    ivory: "#EAF3E4",
    onIvory: "#0A3F1F",
    lit: "#B9E37C",
    onLit: "#0A3315",
    bar: "#1B2B21",
    scrim: "rgba(0,0,0,0.6)",
    shadow: "#000000",
  },
};

export type { Palette };

/** The same palette, in the words of the shared kit's leaf. */
export const leafOf = (p: Palette): LeafColors => ({
  dark: p.dark, art: p.art, bg: p.bg, wash: p.card, tint: p.soft, paper: p.paper, pressed: p.pressed, hair: p.hair, rule: p.rule, field: p.field,
  text: p.text, muted: p.muted, primary: p.primary, action: p.action, accent: p.accent, onAccent: p.onAccent,
  green: p.green, greenFill: p.successFill, red: p.red, redFill: p.dangerFill, redAction: p.dangerAction, warn: p.warning, warnFill: p.warningFill, info: p.info, infoFill: p.infoFill,
  navy: p.navy, leaf: p.leaf, deep: p.deep, gold: p.gold, ivory: p.ivory, onIvory: p.onIvory, lit: p.lit, onLit: p.onLit, bar: p.bar, scrim: p.scrim, shadow: p.shadow,
});
