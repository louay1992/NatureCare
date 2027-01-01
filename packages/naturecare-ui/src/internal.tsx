// Small shared pieces of the kit: right-to-left rows, the kit's text, a chevron. Not exported from the package.
import React from "react";
import { PixelRatio, Platform, StyleSheet, Text as NativeText, type TextProps, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useUITheme } from "./theme";
import { drawnFit, drawnStyle } from "./textRoom";

export const touch = 44;
export const rtlRow: ViewStyle = { flexDirection: "row-reverse", alignItems: "center" };
// Counts read in the same digits as the apps' tab badges on every engine (locale digits differ between Hermes and web).
export const digits = (n: number) => String(n);

export function useType() {
  const theme = useUITheme();
  const k = theme.textScale ?? 1;
  return { theme, px: (n: number) => Math.round(n * k) };
}

/** React Native's text, with the room its letters need where the app's face goes past its line. Every text of the kit is drawn by it. */
export function Text(props: TextProps) {
  const { reach } = useUITheme().font;
  if (!reach) return <NativeText {...props} />;
  const style = StyleSheet.flatten(props.style);
  const grown = props.allowFontScaling === false ? 1 : Math.min(PixelRatio.getFontScale(), props.maxFontSizeMultiplier || Infinity);
  const size = (style?.fontSize ?? 14) * grown;
  const line = style?.lineHeight ? style.lineHeight * grown : size * (reach.ascent + reach.descent);
  const android = Platform.OS === "android", { boxed, fits } = drawnFit(props, android);
  return <NativeText {...props} adjustsFontSizeToFit={fits} style={[props.style, drawnStyle(style, size, line, reach, android, boxed, grown)]} />;
}

/** Kit text: right-aligned, the theme's fonts, sized by the app's text scale (`fixed` keeps navigation labels at
 *  their size, like the bottom bar's). The system text size is capped as in both apps, so layouts hold. */
export function T({ size = 15, bold, color, center, fixed, style, ...props }: TextProps & { size?: number; bold?: boolean; color?: string; center?: boolean; fixed?: boolean }) {
  const { theme, px: scaled } = useType();
  const px = fixed ? (n: number) => n : scaled;
  return (
    <Text
      maxFontSizeMultiplier={1.25}
      // Android's high-quality breaking measures joined Arabic narrower than it draws; simple breaking keeps words whole.
      textBreakStrategy="simple"
      {...props}
      style={[{
        color: color ?? theme.ink, fontSize: px(size), lineHeight: Math.round(px(size) * 1.5), textAlign: center ? "center" : "right", writingDirection: "rtl",
        fontFamily: bold ? theme.font.bold : theme.font.regular, fontWeight: bold ? (theme.font.bold ? theme.font.boldWeight : "700") : undefined,
      }, style]}
    />
  );
}

export function Chevron({ color }: { color: string }) {
  // Points to the left: in right-to-left, the way forward.
  return <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M15 5 L8 12 L15 19" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;
}

