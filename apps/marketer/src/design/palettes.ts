import { color } from "./tokens.ts";

export type Palette = { [Key in keyof typeof color]: string };
type Scheme = { label: string; swatches: [string, string, string]; palette: Palette };

// Light themes take their hero surfaces from their own brand colours (identical to before the hero tokens).
const light = (p: Palette): Palette => ({ ...p, heroFrom: p.brandDeep, heroTo: p.brand, heroMuted: p.brandSoft, onHero: p.onBrand, heroAccent: p.goldSoft });

export const schemes = {
  nature: {
    label: "ناتشر كير",
    swatches: [color.ivory, color.brand, color.gold],
    palette: color,
  },
  moss: {
    label: "زيتوني وعاجي",
    swatches: ["#F0EADC", "#576238", "#FFD95E"],
    palette: light({ ...color, ivory: "#F0EADC", surface: "#FCF9EF", surfaceAlt: "#E9E3D4", brand: "#4C5732",
      brandDeep: "#384024", brandSoft: "#E2E7D4", gold: "#FFD95E", goldSoft: "#FFEDAD", line: "#DFD7C3", lineStrong: "#B6AA8D", fieldLine: "#93845E" }),
  },
  rose: {
    label: "وردي وسماوي",
    swatches: ["#FAF0EA", "#82B0CE", "#E19AA6"],
    palette: light({ ...color, ivory: "#FAF0EA", surface: "#FFFAF7", surfaceAlt: "#DAEAF4", brand: "#2C5372",
      brandDeep: "#24445C", brandSoft: "#D8EAF5", gold: "#E19AA6", goldSoft: "#F4D7DC", line: "#EBD9D2", lineStrong: "#BBA5A3", fieldLine: "#A18380" }),
  },
  cerulean: {
    label: "أزرق وغرافيت",
    swatches: ["#D7D7D7", "#00698C", "#292823"],
    // Its light grey (goldSoft) gives 4.29:1 on the hero's lighter end: the hero accent takes a lighter grey (5.00:1).
    palette: { ...light({ ...color, ivory: "#EFEFEF", surface: "#FBFBFB", surfaceAlt: "#D7D7D7", brand: "#00698C",
      brandDeep: "#00495F", brandSoft: "#D9EDF4", gold: "#292823", goldSoft: "#D7D7D7",
      line: "#DFDFDF", lineStrong: "#ADADAD", fieldLine: "#888888" }), heroAccent: "#E7E7E7" },
  },
  aubergine: {
    label: "باذنجاني وضبابي",
    swatches: ["#DFEDFF", "#3A1F2B", "#8E8E8E"],
    palette: light({ ...color, ivory: "#DFEDFF", surface: "#F7FAFF", surfaceAlt: "#EBF1FA", brand: "#4F2B3B",
      brandDeep: "#3A1F2B", brandSoft: "#ECDCE4", gold: "#8E8E8E", goldSoft: "#DBD9DE", line: "#CCD9EB", lineStrong: "#A8ADC1", fieldLine: "#7D84A2" }),
  },
  violet: {
    label: "بنفسجي وذهبي",
    swatches: ["#F8F7F2", "#7357D8", "#FFD84D"],
    palette: light({ ...color, ivory: "#F8F7F2", surface: "#FFFEFA", surfaceAlt: "#EFEAFB", brand: "#6346BD",
      brandDeep: "#432D84", brandSoft: "#EAE3FD", gold: "#FFD84D", goldSoft: "#FFEAA3", line: "#E6DFED", lineStrong: "#B8A9CB", fieldLine: "#9A84B5" }),
  },
  night: {
    label: "ليلي",
    swatches: ["#0F1611", "#92D4A6", "#DDB86E"],
    // Dark theme: dark surfaces, light text, and a light brand green for text, icons and filled buttons
    // (with dark ink on them). Hero surfaces stay a deep green band with light text.
    palette: { ...color, ivory: "#0F1611", surface: "#17221B", surfaceAlt: "#202D24", line: "#2A382F", lineStrong: "#3B4B40", fieldLine: "#70877A",
      ink: "#E8F0EA", inkSoft: "#B4C3B8", inkFaint: "#97A79C", onBrand: "#08200F", brand: "#92D4A6", brandDeep: "#0C2A18", brandSoft: "#1B3A26",
      gold: "#DDB86E", goldSoft: "#3A3020", goldInk: "#E7C988", success: "#78D6A3", successSoft: "#173A2A", warning: "#F2B860", warningSoft: "#3B2D14",
      danger: "#FF9580", dangerSoft: "#3E1F19", info: "#86C7E8", infoSoft: "#14303E", scrim: "rgba(0,0,0,0.70)",
      heroFrom: "#0A2614", heroTo: "#174428", heroMuted: "#C2E3CB", onHero: "#EEF7F0", heroAccent: "#DDB86E" },
  },
} satisfies Record<string, Scheme>;

export type ThemeName = keyof typeof schemes;
export const themeNames = Object.keys(schemes) as ThemeName[];
export function readThemeName(value: unknown): ThemeName {
  return typeof value === "string" && Object.hasOwn(schemes, value) ? value as ThemeName : "nature";
}

// True for the night theme: the status bar and other system chrome switch to light content.
export const isDark = (name: ThemeName) => name === "night";

export function accentInk(name: ThemeName) {
  if (name === "cerulean") return "#FFFFFF";
  if (name === "aubergine") return "#18111B";
  return "#14301F";
}
