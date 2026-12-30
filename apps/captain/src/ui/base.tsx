// What every part of the captain's app is drawn with: the theme he chose, his letter size and his motion, the text, the icon, and the shapes
// the screens share (createStyles). The shapes are those of the approved design (docs/design/captain-redesign, the kit's src/leaf): a surface
// stands by its ground alone, what floats has a shadow, and only what he writes in has an outline.
import React, { createContext, useContext, useEffect, useState } from "react";
import { AccessibilityInfo, PixelRatio, Platform, StyleSheet, Text as NativeText, View, useWindowDimensions, type TextProps } from "react-native";
import { SvgXml } from "react-native-svg";
import { FIELD, LEAF, NOTE, PANEL, SHEET, alpha, quietAmounts } from "@naturecare/ui";
import { roomStyle } from "@naturecare/ui/src/textRoom";
import { defaults, type Preferences } from "../domain/preferences";
import { palettes, type Palette } from "./palettes";
import { family } from "./fonts";
import { REACH, faceOf, lineOf, sizeWithin, widthOf } from "./face";
import paths from "./icon-paths.json";

export const UiContext = createContext<{
  prefs: Preferences;
  motion: boolean;
  /** A phone of 345 points and less: the pages stand 14 from its edges, not 18. */
  narrow?: boolean;
  blurTarget: React.RefObject<React.ElementRef<typeof View> | null> | null;
}>({
  prefs: defaults,
  motion: true,
  blurTarget: null,
});
export function useTheme() {
  const { prefs, narrow } = useContext(UiContext);
  return (narrow ? narrowThemes : themes)[prefs.theme];
}
export function useMotion() {
  return useContext(UiContext).motion;
}
export function useSystemReducedMotion() {
  const [system, setSystem] = useState(()=>Platform.OS==="web"&&typeof window!=="undefined"
    &&!!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  useEffect(() => {
    if (Platform.OS==="web" && typeof window!=="undefined" && window.matchMedia) {
      const media=window.matchMedia("(prefers-reduced-motion: reduce)");
      const read=()=>setSystem(media.matches);
      read();
      if (media.addEventListener) {media.addEventListener("change",read);return ()=>media.removeEventListener("change",read);}
      media.addListener(read);
      return ()=>media.removeListener(read);
    }
    let live=true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(live)setSystem(value);}).catch(()=>{});
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setSystem,
    );
    return () => { live=false; subscription.remove(); };
  }, []);
  return system;
}
/** How much the captain's own letter size and his phone's enlarge a text. */
export function useLetters() {
  const { fontScale } = useWindowDimensions(), { prefs } = useContext(UiContext);
  return Math.max(1, fontScale) * (prefs.font === "large" ? 1.15 : 1);
}
/**
 * The size at which an amount stands whole in its `room`, `most` at best. An amount never wraps (the currency is joined by
 * a no-break space) and an ellipsis would hide digits, so a long one is smaller from the start; adjustsFontSizeToFit
 * stays as a second guard where the platform has it (not on the web).
 */
export function useFit() {
  const letters = useLetters();
  return (amount: string, room: number, most: number) => sizeWithin(widthOf(amount), room, most, letters);
}

export function Text({ style, children, ...props }: TextProps) {
  const { prefs } = useContext(UiContext);
  const { s } = useTheme();
  const flat = StyleSheet.flatten(style),
    scale = prefs.font === "large" ? 1.15 : 1;
  const size = flat?.fontSize || 15, fontSize = size * scale;
  // A line of its own is kept unless the letters would run into each other.
  const lineHeight = (flat?.lineHeight ? Math.max(flat.lineHeight, size * 1.2) : lineOf(size)) * scale;
  // The phone's own letter size comes on top of both.
  const system = props.allowFontScaling === false ? 1 : Math.min(PixelRatio.getFontScale(), props.maxFontSizeMultiplier || Infinity);
  return (
    <NativeText
      // Android's high-quality line breaking measures joined Arabic runs narrower than they draw, so the last word of a
      // chip or a pill fell onto a hidden second line («كشف القبض» → «كشف», «كيف تكوّن؟» → «كيف»). Simple breaking
      // measures what it draws.
      textBreakStrategy="simple"
      {...props}
      style={[
        s.text,
        style,
        { fontSize, lineHeight, fontFamily: flat?.fontFamily || family(faceOf(flat?.fontWeight)), fontWeight: "normal" },
        roomStyle(flat, fontSize * system, lineHeight * system, REACH),
      ]}
    >
      {/* The currency beside a figure is smaller and lighter than it. */}
      {quietAmounts(children, fontSize, family("Arabic"))}
    </NativeText>
  );
}
export function Icon({
  name,
  size = 22,
  color,
}: {
  name: string;
  size?: number;
  color?: string;
}) {
  const { colors } = useTheme();
  const p = (paths as Record<string, string>)[name] || paths.box;
  return (
    <SvgXml
      xml={`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color || colors.primary}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`}
      width={size}
      height={size}
    />
  );
}
export type Tone = "info" | "success" | "warning" | "danger" | "neutral";
export function toneColors(colors: Palette, tone: Tone) {
  return tone === "info"
    ? { ink: colors.info, fill: colors.infoFill }
    : tone === "success"
      ? { ink: colors.green, fill: colors.successFill }
      : tone === "warning"
        ? { ink: colors.warning, fill: colors.warningFill }
        : tone === "danger"
          ? { ink: colors.red, fill: colors.dangerFill }
          : { ink: colors.muted, fill: colors.soft };
}
/** [round, sharp] of the kit's leaf as a style. */
const cornered = (size: keyof typeof LEAF) => ({ borderRadius: LEAF[size][0], borderBottomLeftRadius: LEAF[size][1] });
// Letters: 15 to read, 17 a part of the page, 22 its name. A page stands 18 from the phone's edges, 14 on a narrow one.
const createStyles = (colors: Palette, side: number) =>
  StyleSheet.create({
    text: { fontSize: 15, lineHeight: 24, color: colors.text, textAlign: "right", writingDirection: "rtl", flexShrink: 1, minWidth: 0 },
    row: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
    card: { backgroundColor: colors.card, borderRadius: PANEL, paddingVertical: 14, paddingHorizontal: 16 },
    button: { minHeight: 56, paddingHorizontal: 18, paddingVertical: 10, ...cornered("body"), flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 10 },
    buttonText: { fontSize: 17, lineHeight: 25, fontWeight: "700", textAlign: "center", flexShrink: 1 },
    hero: { padding: 22, ...cornered("body"), flexDirection: "row-reverse", alignItems: "center", gap: 12 },
    input: { backgroundColor: colors.bg, borderColor: colors.field, borderWidth: 1.5, borderRadius: FIELD, minHeight: 54, paddingHorizontal: 16, paddingVertical: 8, fontSize: 16, fontFamily: family("Arabic"), textAlign: "right", color: colors.text },
    muted: { color: colors.muted, fontSize: 13, lineHeight: 21 },
    heading: { fontSize: 17, lineHeight: 26, fontWeight: "700" },
    pageTitle: { fontSize: 22, lineHeight: 31, fontWeight: "700" },
    sheet: { backgroundColor: colors.bg, borderTopLeftRadius: SHEET, borderTopRightRadius: SHEET, overflow: "hidden" },
    sheetFooter: { paddingHorizontal: side, paddingTop: 4, paddingBottom: 14, gap: 8, backgroundColor: colors.bg },
    sheetHeading: { minHeight: 72, paddingTop: 20, paddingBottom: 10, paddingHorizontal: side, flexDirection: "row-reverse", alignItems: "center", gap: 10 },
    iconButton: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 24, backgroundColor: colors.card },
    chip: { minHeight: 48, paddingVertical: 4, paddingHorizontal: 16, ...cornered("chip"), backgroundColor: colors.card, flexDirection: "row-reverse", alignItems: "center", gap: 8 },
    content: { paddingHorizontal: side, paddingTop: 6, gap: 12, paddingBottom: 32 },
    notice: { borderRadius: NOTE, paddingVertical: 13, paddingHorizontal: 16, gap: 4, backgroundColor: colors.warningFill },
    // Nothing is ruled off: air parts what a line used to.
    hr: { height: 0, marginVertical: 6 },
  });
const themesAt = (side: number) => ({
  cedar: { colors: palettes.cedar, s: createStyles(palettes.cedar, side), side },
  coast: { colors: palettes.coast, s: createStyles(palettes.coast, side), side },
  sun: { colors: palettes.sun, s: createStyles(palettes.sun, side), side },
  night: { colors: palettes.night, s: createStyles(palettes.night, side), side },
});
export const themes = themesAt(18);
const narrowThemes = themesAt(14);
/** The shadow of a window that rises over the page. */
export const sheetShadow = (colors: Palette) => `0px -20px 50px -20px ${alpha(colors.shadow, 0.5)}`;
