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
  info: string;
  infoFill: string;
  /** Boundary of inputs and outlined controls: at least 3:1 against card and bg. */
  field: string;
}

// One brand with the marketer app (logo of 29 Nov 2026): forest green, bag gold, warm ivory. 60/30/10:
// bg is the 60, cards the 30, and gold the 10 for one action per screen. Status colours have four meanings only:
// info (new, in delivery), success (delivered), warning (needs follow-up) and danger (cancelled, returned).
export const palettes: Record<Preferences["theme"], Palette> = {
  sun: {
    name:"وضوح تحت الشمس", dark:false,
    bg:"#F1F4F4", card:"#FFFFFF", navy:"#062B3D", soft:"#D9E9F0",
    accent:"#F4B884",onAccent:"#301A07", primary:"#073F59",action:"#003348",
    text:"#061B24", muted:"#263A44", border:"#73848C", headerText:"#FFFFFF",
    green:"#035731",successFill:"#DFF8EA",red:"#8B1610",dangerFill:"#FFECEB",
    warning:"#693400",warningFill:"#FFF1D6",dangerAction:"#87150F",info:"#003F60",infoFill:"#E4F1FF",field:"#334E5A",
  },
  cedar: {
    name: "أخضر NatureCare",
    dark: false,
    bg: "#F6F7F2",
    card: "#FFFFFF",
    navy: "#08341D",
    soft: "#E3EFE2",
    accent: "#D4AA5C",
    onAccent: "#08341D",
    primary: "#0F4A2B",
    action: "#0F4A2B",
    text: "#14301F",
    muted: "#4A6253",
    border: "#E0E6D8",
    headerText: "#D8E8DC",
    green: "#1F7A4D",
    successFill: "#E2F2E7",
    red: "#A8321F",
    dangerFill: "#FBE6E1",
    dangerAction: "#A8321F",
    warning: "#8A5200",
    warningFill: "#FDF0D5",
    info: "#1F5F7A",
    infoFill: "#E0EEF4",
    field: "#7E9473",
  },
  coast: {
    name: "أزرق الساحل",
    dark: false,
    bg: "#EFF4F6",
    card: "#FCFEFF",
    navy: "#1B4258",
    soft: "#E2EDF3",
    accent: "#E8B49A",
    onAccent: "#3F2318",
    primary: "#1F5870",
    action: "#1F5870",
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
    info: "#2B5C86",
    infoFill: "#E1ECF6",
    field: "#6E8796",
  },
  night: {
    name: "ليل عميق",
    dark: true,
    bg: "#0B1410",
    card: "#14211B",
    navy: "#0F2A1C",
    soft: "#1D3127",
    accent: "#E2BD73",
    onAccent: "#1D1405",
    primary: "#9BD6B0",
    action: "#2E7D55",
    text: "#EEF3EC",
    muted: "#A9BAB0",
    border: "#26392F",
    headerText: "#CFE3D6",
    green: "#7DD3A0",
    successFill: "#173A28",
    red: "#FF9B8C",
    dangerFill: "#3A1D19",
    dangerAction: "#B8473A",
    warning: "#F0C670",
    warningFill: "#3A2E14",
    info: "#8CC8E6",
    infoFill: "#15303D",
    field: "#6F8A7B",
  },
};

export type { Palette };
