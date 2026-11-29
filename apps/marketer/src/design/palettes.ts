import { color } from "./tokens.ts";

export type Palette = { [Key in keyof typeof color]: string };
type Scheme = { label: string; swatches: [string, string, string]; palette: Palette };

export const schemes = {
  nature: {
    label: "ناتشر كير",
    swatches: [color.ivory, color.brand, color.gold],
    palette: color,
  },
  moss: {
    label: "زيتوني وعاجي",
    swatches: ["#F0EADC", "#576238", "#FFD95E"],
    palette: { ...color, ivory: "#F0EADC", surface: "#FCF9EF", surfaceAlt: "#E9E3D4", brand: "#4C5732",
      brandDeep: "#384024", brandSoft: "#E2E7D4", gold: "#FFD95E", goldSoft: "#FFEDAD", line: "#DFD7C3", lineStrong: "#B6AA8D", fieldLine: "#93845E" },
  },
  rose: {
    label: "وردي وسماوي",
    swatches: ["#FAF0EA", "#82B0CE", "#E19AA6"],
    palette: { ...color, ivory: "#FAF0EA", surface: "#FFFAF7", surfaceAlt: "#DAEAF4", brand: "#2C5372",
      brandDeep: "#24445C", brandSoft: "#D8EAF5", gold: "#E19AA6", goldSoft: "#F4D7DC", line: "#EBD9D2", lineStrong: "#BBA5A3", fieldLine: "#A18380" },
  },
  cerulean: {
    label: "أزرق وغرافيت",
    swatches: ["#D7D7D7", "#00698C", "#292823"],
    palette: { ...color, ivory: "#EFEFEF", surface: "#FBFBFB", surfaceAlt: "#D7D7D7", brand: "#00698C",
      brandDeep: "#00495F", brandSoft: "#D9EDF4", gold: "#292823", goldSoft: "#D7D7D7",
      line: "#DFDFDF", lineStrong: "#ADADAD", fieldLine: "#888888" },
  },
  aubergine: {
    label: "باذنجاني وضبابي",
    swatches: ["#DFEDFF", "#3A1F2B", "#8E8E8E"],
    palette: { ...color, ivory: "#DFEDFF", surface: "#F7FAFF", surfaceAlt: "#EBF1FA", brand: "#4F2B3B",
      brandDeep: "#3A1F2B", brandSoft: "#ECDCE4", gold: "#8E8E8E", goldSoft: "#DBD9DE", line: "#CCD9EB", lineStrong: "#A8ADC1", fieldLine: "#7D84A2" },
  },
  violet: {
    label: "بنفسجي وذهبي",
    swatches: ["#F8F7F2", "#7357D8", "#FFD84D"],
    palette: { ...color, ivory: "#F8F7F2", surface: "#FFFEFA", surfaceAlt: "#EFEAFB", brand: "#6346BD",
      brandDeep: "#432D84", brandSoft: "#EAE3FD", gold: "#FFD84D", goldSoft: "#FFEAA3", line: "#E6DFED", lineStrong: "#B8A9CB", fieldLine: "#9A84B5" },
  },
} satisfies Record<string, Scheme>;

export type ThemeName = keyof typeof schemes;
export const themeNames = Object.keys(schemes) as ThemeName[];
export function readThemeName(value: unknown): ThemeName {
  return typeof value === "string" && Object.hasOwn(schemes, value) ? value as ThemeName : "nature";
}

export function accentInk(name: ThemeName) {
  if (name === "cerulean") return "#FFFFFF";
  if (name === "aubergine") return "#18111B";
  return "#17302A";
}
