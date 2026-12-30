// One design kit for the marketer and captain apps (owner decision, 1 December 2026). Each app keeps its own palettes,
// themes and card densities; it maps them onto this small semantic theme once, in NatureCareUIProvider, and every
// shared component reads from here. Layout is right-to-left by hand (row-reverse, right-aligned text), as in both apps.
import React, { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AccessibilityInfo, type ImageSourcePropType } from "react-native";
import type { LeafColors } from "./leaf/colors";
import type { LeafArt } from "./leaf/Ground";
import type { Reach } from "./textRoom";

/** An app's own artwork of the flower (the customer app, owner, 25 December 2026): one picture for the mark, the same
 *  picture in three rings that lie over each other exactly (heart, inner leaves, outer leaves), and one leaf alone. */
export type LogoRings = readonly [ImageSourcePropType, ImageSourcePropType, ImageSourcePropType];
export type LogoArt = { mark: ImageSourcePropType; rings: LogoRings; leaf: ImageSourcePropType;
  /** The rings for a header's mark (up to 48), light enough to travel inside the program. */ small?: LogoRings };

export type UITheme = {
  surface: string; surfaceAlt: string; ink: string; inkSoft: string; line: string;
  brand: string; brandSoft: string; onBrand: string; gold: string; goldSoft: string;
  /** Text and icons on goldSoft (at least 4.5:1 in every theme). */
  goldInk: string;
  success: string; successSoft: string; warning: string; warningSoft: string;
  danger: string; dangerSoft: string; info: string; infoSoft: string;
  /** Behind every window: 70% of the darkest brand tone (owner reference). */
  scrim: string;
  /** xl: sheets (the app's own sheet corners); falls back to lg. */
  radius: { sm: number; md: number; lg: number; xl?: number };
  font: { regular?: string; bold?: string; /** Two more weights, for a face that has them: a name in a list, a figure that is the page. */ semi?: string; heavy?: string; /** Asked of a bold line beside its own face, for letters that face lacks. */ boldWeight?: "700";
    /** A face whose letters go past their line says how far, and every text of the kit gets that room (textRoom.ts). */ reach?: Reach };
  /** Card density chosen by the user in the app (compact cards use tighter padding). */
  density: "comfortable" | "compact";
  /** The app's own text size (the captain's «كبير» is 1.15); shared text is sized by it. Defaults to 1. */
  textScale?: number;
  /** The hand that holds the phone: what is done with a customer stands on the side of its thumb (`useThumbRow`). Defaults to the right hand. */
  hand?: "right" | "left";
  /** Filled brand surfaces under on-brand text (selected tiles and pills, the main button). Defaults to `brand`; a dark
   *  theme whose brand is a light tint for text passes its deeper action colour here. */
  brandFill?: string;
  /** The edge of an input (search box, place field): at least 3:1 against surface (WCAG 1.4.11). Defaults to `inkSoft`. */
  fieldLine?: string;
  /** The outline of a surface (a card, a tile, an option not chosen). An app whose surfaces stand by their ground alone
   *  passes "transparent" and keeps `line` for the threads inside them. Defaults to `line`. */
  frame?: string;
  /** The ground of a window, of what floats over the page, and of what is written in. Defaults to `surface`. */
  window?: string;
  /** Text on gold (counts, badges). Defaults to a deep green ink. */
  onGold?: string;
  /** The hero band (balance cards, the pump meter): a dark gradient with light text in every theme. */
  heroFrom: string; heroTo: string; onHero: string;
  /** A 1px edge around hero panels on a dark page (the night theme), where the band would otherwise melt into it. */
  heroEdge?: string;
  /** The app's artwork of the logo, drawn by NatureCareFlower and AnimatedLogo in place of the traced flower. */
  logo?: LogoArt;
  /** The whole palette of the leaf design (leaf/colors.ts), for an app that has it; without it the leaf's parts take the nearest colours of this theme. */
  leaf?: LeafColors;
  /** The app's own icons by name, as paths in a 24 box, for the leaf's parts. */
  icons?: Readonly<Record<string, string>>;
  /** The pictures of the green leaf and of the day's flower (leaf/Ground.tsx). */
  leafArt?: LeafArt;
};

/** NatureCare light defaults (marketer tokens of 29 Nov 2026); apps override with their active theme. */
export const defaultTheme: UITheme = {
  surface: "#ffffff", surfaceAlt: "#ecf0e5", ink: "#14301f", inkSoft: "#4a6253", line: "#e1e7d9",
  brand: "#0f4a2b", brandSoft: "#e3efe2", onBrand: "#fffaf0", gold: "#d4aa5c", goldSoft: "#f7ecd3", goldInk: "#7a5516",
  success: "#1f7a4d", successSoft: "#dff2e6", warning: "#9a5b00", warningSoft: "#fdecc8",
  danger: "#a8321f", dangerSoft: "#fbe3de", info: "#1f5f7a", infoSoft: "#dcedf4",
  scrim: "rgba(8,30,18,0.70)", radius: { sm: 10, md: 16, lg: 24 }, font: {}, density: "comfortable", textScale: 1,
  heroFrom: "#08341d", heroTo: "#0f4a2b", onHero: "#fffaf0",
};

type Ctx = { theme: UITheme; reduceMotion: boolean };
const UIContext = createContext<Ctx>({ theme: defaultTheme, reduceMotion: false });

/** The system "remove animations" setting, kept live. */
export function useSystemReduceMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (alive) setReduced(value); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => { alive = false; sub.remove(); };
  }, []);
  return reduced;
}

/**
 * Wrap each app once. `reduceMotion` is the app's own setting (captain motion preference, marketer appearance); the
 * system setting always wins as well, so a user who turned animations off never sees them.
 */
export function NatureCareUIProvider({ theme, reduceMotion = false, children }: { theme?: Partial<UITheme>; reduceMotion?: boolean; children: ReactNode }) {
  const system = useSystemReduceMotion();
  const value = useMemo(() => ({ theme: { ...defaultTheme, ...theme, radius: { ...defaultTheme.radius, ...theme?.radius }, font: { ...defaultTheme.font, ...theme?.font } },
    reduceMotion: reduceMotion || system }), [theme, reduceMotion, system]);
  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

export const useUITheme = () => useContext(UIContext).theme;
export const useReduceMotion = () => useContext(UIContext).reduceMotion;

/** The four badge meanings used across both apps (owner decision: four meanings instead of six colours). */
export type Meaning = "done" | "attention" | "problem" | "info";
export function meaningColors(theme: UITheme, meaning: Meaning) {
  return {
    done: { ink: theme.success, fill: theme.successSoft },
    attention: { ink: theme.warning, fill: theme.warningSoft },
    problem: { ink: theme.danger, fill: theme.dangerSoft },
    info: { ink: theme.info, fill: theme.infoSoft },
  }[meaning];
}
