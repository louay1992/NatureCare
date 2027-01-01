// The text and the icon of the leaf's parts: four weights of the app's face, its own open lines, sized by the app's letters.
import React from "react";
import { Text as NativeText, View, useWindowDimensions, type TextProps } from "react-native";
import { SvgXml } from "react-native-svg";
import { Text } from "../internal";
import { useUITheme } from "../theme";
import { QUIET, amountParts } from "./figures";
import { useLeaf } from "./colors";

/** The line of a text that asks for none: open where it is read, closer the larger it is. */
export function lineOf(size: number) {
  return size * (size <= 16 ? 1.6 : size <= 20 ? 1.5 : size <= 26 ? 1.4 : 1.28);
}

/** How much the user's own letter size and the phone's enlarge a text. */
export function useLetters() {
  const { fontScale } = useWindowDimensions();
  return Math.max(1, fontScale) * (useUITheme().textScale ?? 1);
}

/** The same words, with the currency of every amount smaller and lighter than its figures. `size` is the size the words are drawn at. */
export function quietAmounts(children: React.ReactNode, size: number, regular?: string): React.ReactNode {
  const quiet = Math.max(12, size * QUIET);
  if (size - quiet < 0.5) return children;
  const cut = (text: string, at: string) => {
    const parts = amountParts(text);
    return parts.length < 2 ? text : parts.map((part, i) => (i % 2 ? <NativeText key={at + i} style={{ fontSize: quiet, fontFamily: regular, fontWeight: "normal" }}>{part}</NativeText> : part));
  };
  if (typeof children === "string") return cut(children, "a");
  if (Array.isArray(children) && children.some((child) => typeof child === "string" && amountParts(child).length > 1))
    return children.map((child, i) => (typeof child === "string" ? <React.Fragment key={"t" + i}>{cut(child, "b" + i)}</React.Fragment> : child));
  return children;
}

export type LeafWeight = 400 | 600 | 700 | 800;

export function L({ size = 15, weight = 400, color, center, end, style, children, ...props }: TextProps & {
  size?: number; weight?: LeafWeight; color?: string; center?: boolean; /** Against the far edge of its box. */ end?: boolean;
}) {
  const theme = useUITheme(), colors = useLeaf(), { font } = theme, scale = theme.textScale ?? 1;
  const face = weight >= 800 ? font.heavy ?? font.bold : weight >= 700 ? font.bold : weight >= 600 ? font.semi ?? font.bold : font.regular;
  const drawn = weight === 400 || face !== undefined;
  return (
    // Android's high-quality breaking measures joined Arabic narrower than it draws; simple breaking keeps words whole.
    <Text textBreakStrategy="simple" {...props} style={[{
      color: color ?? colors.text, fontSize: size * scale, lineHeight: lineOf(size) * scale, textAlign: center ? "center" : end ? "left" : "right", writingDirection: "rtl",
      flexShrink: 1, minWidth: 0, fontFamily: face, fontWeight: drawn ? "normal" : String(weight) as "600" | "700" | "800",
    }, style]}>
      {quietAmounts(children, size * scale, font.regular)}
    </Text>
  );
}

/** One line of two pieces: what must be read, and a second one that stands beside it only while both fit whole. It falls to a line that is not shown
 *  otherwise, so no narrow page and no large letters ever show half an hour or half an amount. `before`: the second piece is read first. */
export function Cut({ must, more, before, size = 15, ...props }: Omit<React.ComponentProps<typeof L>, "children" | "numberOfLines"> & { must: string; more?: string; before?: boolean }) {
  const { fontScale } = useWindowDimensions(), scale = useUITheme().textScale ?? 1;
  return (
    <View style={{ flexDirection: before ? "row" : "row-reverse", justifyContent: before ? "flex-end" : "flex-start", flexWrap: "wrap", height: Math.floor(lineOf(size) * scale * fontScale), overflow: "hidden" }}>
      <L {...props} size={size} numberOfLines={1}>{must}</L>
      {!!more && <L {...props} size={size} numberOfLines={1}>{more}</L>}
    </View>
  );
}

/** Beside a long word an icon keeps its size (a browser would press it). */
const KEPT = { flexShrink: 0 };
/** An icon of the app's own set, by its name. Its drawing is read once, not at every touch of the page it stands on. */
export const LeafIcon = React.memo(function LeafIcon({ name, size = 22, color, stroke = 1.9 }: { name: string; size?: number; color?: string; stroke?: number }) {
  const { icons } = useUITheme(), colors = useLeaf();
  const paths = icons?.[name] ?? icons?.box ?? "";
  return <SvgXml width={size} height={size} style={KEPT}
    xml={`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color ?? colors.primary}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`} />;
});
