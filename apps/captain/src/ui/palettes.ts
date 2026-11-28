import type { Preferences } from "../domain/preferences";

interface Palette {
  name: string;
  dark: boolean;
  bg: string;
  card: string;
  navy: string;
  soft: string;
  accent: string;
  onAccent: string;
  primary: string;
  action: string;
  text: string;
  muted: string;
  border: string;
  headerText: string;
  green: string;
  successFill: string;
  red: string;
  dangerFill: string;
  warning: string;
  warningFill: string;
  dangerAction: string;
}

export const palettes: Record<Preferences["theme"], Palette> = {
  cedar: {
    name: "أخضر الأرز",
    dark: false,
    bg: "#F4F2E9",
    card: "#FFFEFA",
    navy: "#16483A",
    soft: "#E6EFE7",
    accent: "#EDC36C",
    onAccent: "#382813",
    primary: "#175E49",
    action: "#195E4B",
    text: "#172F28",
    muted: "#4C6258",
    border: "#D9E3D8",
    headerText: "#E0EEE5",
    green: "#18734E",
    successFill: "#E3F3E7",
    red: "#A33130",
    dangerFill: "#FBE9E6",
    dangerAction: "#A33130",
    warning: "#79511A",
    warningFill: "#F8EED5",
  },
  coast: {
    name: "أزرق الساحل",
    dark: false,
    bg: "#EFF4F6",
    card: "#FCFEFF",
    navy: "#214C64",
    soft: "#E2EDF3",
    accent: "#F2BEA4",
    onAccent: "#49291D",
    primary: "#215C75",
    action: "#23617B",
    text: "#183745",
    muted: "#4C6472",
    border: "#D6E3EA",
    headerText: "#E1EDF3",
    green: "#18734E",
    successFill: "#E3F3E7",
    red: "#A33130",
    dangerFill: "#FBE9E6",
    dangerAction: "#A33130",
    warning: "#79511A",
    warningFill: "#F8EED5",
  },
  night: {
    name: "ليل هادئ",
    dark: true,
    bg: "#111C25",
    card: "#1A2B37",
    navy: "#253C4B",
    soft: "#263D4A",
    accent: "#E9BC82",
    onAccent: "#342417",
    primary: "#ACDBED",
    action: "#2D6179",
    text: "#F0F5F6",
    muted: "#BDCDD5",
    border: "#3B5261",
    headerText: "#D4E3EA",
    green: "#9ADCB8",
    successFill: "#244437",
    red: "#FFB5AC",
    dangerFill: "#452C30",
    dangerAction: "#9B3937",
    warning: "#F1CF98",
    warningFill: "#453B31",
  },
};

export type { Palette };
