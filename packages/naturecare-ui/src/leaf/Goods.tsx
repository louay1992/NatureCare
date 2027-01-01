// Goods as they stand on a page of the leaf design (the captain app, approved 29 December 2026). A product is one leaf: its picture and its
// count together, so a list is read by its numbers. With it, what the pages about goods are made of: a product's line, the stepper that adds
// and changes, the parts of one amount, who hands to whom, what happened and when, and the leaf's own headline. Nothing here counts anything.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, TextInput, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { rtlRow } from "../internal";
import { useReduceMotion, useUITheme } from "../theme";
import { mix, useLeaf, type LeafColors } from "./colors";
import { useRoom } from "./frame";
import { useDew } from "./Ground";
import { useOnLeaf } from "./onLeaf";
import { Picture } from "./Picture";
import { Lit, Squeeze } from "./press";
import { useOnGround } from "./Rows";
import { gutter, isBig, leaf } from "./shape";
import { settled } from "./spring";
import { L, LeafIcon, useLetters } from "./text";
import { selectWritten } from "../written";

/** How a product stands: he has it, it is running out, none may be given (all promised), none at all, it is on the way to him. */
export type GoodsTone = "ok" | "low" | "held" | "gone" | "way";
const inkOf = (c: LeafColors, tone: GoodsTone) => tone === "low" ? { fill: c.warnFill, ink: c.warn, small: c.warn } : tone === "held" || tone === "gone" ? { fill: c.redFill, ink: c.red, small: c.red }
  : tone === "way" ? { fill: c.infoFill, ink: c.info, small: c.info } : { fill: c.tint, ink: c.primary, small: c.muted };

export type GoodsBlockProps = {
  image: ImageSourcePropType;
  /** The count that matters here. An empty one is a question: it is not known yet. */
  figure: number | string;
  /** Under it, in two short words: «من 14». */
  note?: string;
  tone?: GoodsTone; size?: "row" | "tight" | "large";
  /** Some rows of this list say something under their count: the counts then stand on one column. */ noted?: boolean;
  /** «×3»: how many of it, not how many he has. */ times?: boolean;
};
/** A product: its picture with its count beside it, on one leaf. */
export function GoodsBlock({ image, figure, note, tone = "ok", size = "row", noted, times }: GoodsBlockProps) {
  const c = useLeaf(), letters = useLetters(), { width } = useRoom(), { fill, ink, small } = inkOf(c, tone);
  const narrow = width <= 369, tiny = width <= 345, large = size === "large", tight = size === "tight", said = typeof figure === "number" ? figure.toLocaleString("en-US") : figure || "؟", long = said.length > 5;
  const high = large ? (narrow ? 88 : 112) : tight ? Math.max(46, 36.9 * letters + 4) : Math.max(56, 40.6 * letters + 6);
  const picture = large ? (narrow ? 84 : 112) : tight ? 44 : tiny ? (isBig(letters) ? 40 : 46) : 54;
  const column = large ? (narrow ? 66 : 92) : (tiny ? 10 : 16) + (noted ? 39 : 35) * letters;
  const figures = large ? (long ? 30 : narrow ? 36 : 50) * Math.min(letters, 1.15) / letters : long || (tiny && isBig(letters)) ? 15 : tight ? 17 : 20;
  return (
    <View style={[rtlRow, { alignItems: "stretch", alignSelf: large ? "flex-start" : undefined, height: high, overflow: "hidden", backgroundColor: fill, flexShrink: 0 }, large ? { borderRadius: narrow ? 26 : 32, borderBottomLeftRadius: narrow ? 9 : 11 } : tight ? { borderRadius: 16, borderBottomLeftRadius: 6 } : { borderRadius: 19, borderBottomLeftRadius: 7 }]}>
      <View style={[{ width: picture, height: "100%" }, tone === "gone" && { opacity: 0.55, filter: [{ grayscale: 1 }] }, tone === "way" && { opacity: 0.8 }]}>
        <Picture source={image} resizeMode="cover" accessible={false} accessibilityIgnoresInvertColors style={{ width: "100%", height: "100%" }} />
      </View>
      <View style={{ minWidth: column, paddingHorizontal: large ? (narrow ? 9 : 14) : tiny ? 5 : 8, alignItems: "center", justifyContent: "center" }}>
        <L center weight={large ? 800 : 700} size={figures} color={ink} numberOfLines={1} style={{ lineHeight: undefined, fontVariant: ["tabular-nums"] }}>{times ? "×" + said : said}</L>
        {!!note && <L center size={large ? 14 : 12} color={small} numberOfLines={1} style={{ lineHeight: undefined, marginTop: large ? -2 : -1 }}>{note}</L>}
      </View>
    </View>
  );
}

/** One small thing said about a product: a reason, a reservation, a road. */
export type GoodsBit = string | { text: string; icon?: string; tone?: "bad" | "warn" | "good" | "info" | "text"; strong?: boolean };
/** They are read as one sentence, each in its own colour; one that has its own icon stands apart. */
export function GoodsBits({ items, style }: { items: (GoodsBit | false | null | undefined | "")[]; style?: StyleProp<ViewStyle> }) {
  const c = useLeaf(), groups: Exclude<GoodsBit, string>[][] = [];
  for (const item of items) {
    if (!item) continue;
    const bit = typeof item === "string" ? { text: item } : item, last = groups[groups.length - 1];
    if (last && !bit.icon && !last[0].icon) last.push(bit); else groups.push([bit]);
  }
  const ink = (x: Exclude<GoodsBit, string>) => (x.tone === "bad" ? c.red : x.tone === "warn" ? c.warn : x.tone === "good" ? c.green : x.tone === "info" ? c.info : x.tone === "text" ? c.text : c.muted);
  const heavy = (x: Exclude<GoodsBit, string>) => (x.strong || x.tone === "bad" ? 700 as const : 400 as const);
  if (!groups.length) return null;
  return (
    <View style={[rtlRow, { flexWrap: "wrap", columnGap: 14, marginTop: 1 }, style]}>
      {groups.map((group, i) => (
        <View key={i} style={[rtlRow, { gap: 4, maxWidth: "100%" }]}>
          {!!group[0].icon && <LeafIcon name={group[0].icon} size={15} color={ink(group[0])} />}
          <L size={13} weight={heavy(group[0])} color={ink(group[0])}>{group.length === 1 ? group[0].text : group.map((x, n) => <L key={n} size={13} weight={heavy(x)} color={ink(x)}>{x.text}{n < group.length - 1 ? "، " : ""}</L>)}</L>
        </View>
      ))}
    </View>
  );
}

export type GoodsRowProps = {
  /** Its count beside its picture, or only its picture where he chooses. */ block?: GoodsBlockProps; image?: ImageSourcePropType;
  title: string; bits?: (GoodsBit | false | null | undefined | "")[];
  onPress?: () => void; label?: string; hint?: string; testID?: string; disabled?: boolean;
  /** At its end: a stepper, a mark he sets, a word. It is pressed by itself. */ end?: React.ReactNode;
  children?: React.ReactNode; tight?: boolean; style?: StyleProp<ViewStyle>; role?: "button" | "checkbox"; on?: boolean;
  /** What stands at the end lies on the second line, so the name has the whole width: where he chooses products. */ low?: boolean;
};
/** One product, one line of the paper. */
export function GoodsRow({ block, image, title, bits = [], onPress, label, hint, testID, disabled, end, children, tight, style, role = "button", on, low }: GoodsRowProps) {
  const c = useLeaf(), ground = useOnGround(), { width } = useRoom(), letters = useLetters(), big = isBig(letters);
  const says = bits.filter(Boolean).map((bit) => (typeof bit === "string" ? bit : (bit as { text: string }).text));
  // A stepper beside a long name in large letters on a narrow phone leaves no room for the name: it goes under it.
  const under = !!end && !low && big && width <= 400;
  // Longer words than fit beside the stepper have the line, and it comes under them.
  const need = Math.min(120, 6.6 * says.join("، ").length) * letters;
  const words = (
    <View style={{ flex: 1, minWidth: 0 }}>
      <L weight={600} numberOfLines={tight ? (big ? 3 : 2) : 4} style={tight ? { lineHeight: undefined } : undefined}>{unbroken(title)}</L>
      {low ? <View style={[rtlRow, { alignItems: "center", flexWrap: "wrap", columnGap: 8, minHeight: 50 }]}><View style={{ flexGrow: 1, flexShrink: 1, width: need, minWidth: 0 }}><GoodsBits items={bits} /></View><View style={{ marginRight: "auto" }}>{end}</View></View> : <GoodsBits items={bits} />}
      {children}
      {under && <View style={{ alignItems: "flex-end", marginTop: 6 }}>{end}</View>}
    </View>
  );
  const box: ViewStyle = { ...rtlRow, gap: width <= 339 ? 11 : 14, width: "100%", minHeight: tight ? 58 : 74, paddingVertical: tight ? 5 : 9, paddingHorizontal: ground ? 14 : 0 };
  const picture = block ? <GoodsBlock {...block} size={tight ? "tight" : block.size} /> : image ? <Picture source={image} accessible={false} accessibilityIgnoresInvertColors style={[{ width: 48, height: 48, backgroundColor: c.tint }, leaf("tile")]} /> : null;
  const line = <>{picture}{words}{under || low ? null : end}</>;
  // A still line with a sentence of its own is read as that one sentence, unless something in it is pressed.
  if (!onPress) return <View testID={testID} {...(label && !end && !children ? { accessible: true, accessibilityLabel: label } : null)} style={[box, style]}>{line}</View>;
  const how = { onPress, disabled, accessibilityRole: role, accessibilityLabel: label ?? [title, ...says].join("، "), accessibilityHint: hint, "aria-checked": role === "checkbox" ? !!on : undefined, accessibilityState: { disabled: !!disabled, ...(role === "checkbox" ? { checked: !!on } : null) } } as const;
  // What stands at the end is pressed by itself, so the line's own press lies under it and not around it.
  if (end) return (
    <View style={[box, style]}>
      <Lit {...how} testID={testID} past={ground ? -5 : 10} style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}><View /></Lit>
      <View pointerEvents="none">{picture}</View>
      <View pointerEvents="box-none" style={{ flex: 1, minWidth: 0 }}><View pointerEvents={children || under || low ? "box-none" : "none"}>{words}</View></View>
      {under || low ? null : end}
    </View>
  );
  return <Lit {...how} testID={testID} past={ground ? -5 : 10} style={[box, disabled && { opacity: 0.5 }, style]}>{line}</Lit>;
}

/** What is written on a filled surface, in every theme. */
export const onFill = "#FFFFFF";
/** A size stays with its unit and an hour with its half of the day: «15 مل», «4:27 م» never break between two lines. */
export const unbroken = (name: string) => name.replace(/(\d) (?=مل|غ|حبة|حبات|قطع|ظرف|كبسول)/g, "$1\u00a0").replace(/(SPF) (?=\d)/g, "$1\u00a0").replace(/(:\d\d) (?=[مص])/g, "$1\u00a0");

const WHOLE = 143, SHUT = 50;
/** Adds a product and changes how many. It lies there whole from the start and only the leaf around it opens, so neither the line nor the plus moves. */
export function GoodsCount({ value, onChange, max = 99999, name, disabled, onFull, testID, ids, addLabel, wide }: {
  value: number; onChange: (value: number) => void; max?: number; /** The product. */ name: string; disabled?: boolean; /** He asked for more than there is. */ onFull?: () => void; testID?: string; /** Other names for its two keys. */ ids?: { more: string; fewer: string }; addLabel?: string; /** Stands open at 0 too: a number he sets, not a product he picks. */ wide?: boolean;
}) {
  const c = useLeaf(), theme = useUITheme(), still = useReduceMotion(), ground = useOnGround(), scale = Math.min(theme.textScale ?? 1, 1.2), open = value > 0 || !!wide, at = useRef(new Animated.Value(open ? 1 : 0)).current;
  const [typed, setTyped] = useState<string | null>(null), added = useRef(0);
  useEffect(() => {
    if (still) { at.stopAnimation(); at.setValue(open ? 1 : 0); return; }
    const run = Animated.timing(at, { toValue: open ? 1 : 0, duration: open ? 270 : 200, easing: settled, useNativeDriver: false, isInteraction: false });
    run.start();
    return () => run.stop();
  }, [open, still, at]);
  const more = () => { added.current = Date.now(); if (value >= max) { onFull?.(); return; } setTyped(null); onChange(value + 1); };
  // A fast second tap on the plus never lands on a minus that has just opened there.
  const fewer = () => { if (!value || (!wide && value <= 1 && Date.now() - added.current < 380)) return; setTyped(null); onChange(value - 1); };
  const write = (text: string) => {
    const figures = text.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 1776 ? 1776 : 1632))).replace(/\D/g, "").slice(0, 10);
    if (!figures) { setTyped(""); return; }
    const n = Number(figures);
    if (n > max) { onFull?.(); setTyped(null); onChange(max); return; }
    setTyped(n ? null : figures);
    if (n) onChange(n);
  };
  const key = (icon: string, label: string, press: () => void, off: boolean, wide: number, id?: string) => (
    <Pressable testID={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={press} style={({ pressed }) => ({ width: wide, height: 50, alignItems: "center", justifyContent: "center", opacity: off ? 0.35 : pressed ? 0.6 : 1 })}><LeafIcon name={icon} size={20} /></Pressable>
  );
  return (
    <View style={{ width: WHOLE, height: 50, alignSelf: "center", flexShrink: 0 }} pointerEvents="box-none">
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0, bottom: 0, width: at.interpolate({ inputRange: [0, 1], outputRange: [SHUT, WHOLE] }), backgroundColor: c.tint }, leaf("key")]} />
      <Animated.View pointerEvents={open ? "auto" : "none"} aria-hidden={!open || undefined} importantForAccessibility={open ? "auto" : "no-hide-descendants"} accessibilityElementsHidden={!open}
        style={[rtlRow, { position: "absolute", right: 0, top: 0, bottom: 0, opacity: at, transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] }]}>
        {open && key(value <= 1 && !wide ? "trash" : "minus", `إنقاص ${name}`, fewer, !!disabled || !value, 49, ids?.fewer ?? (testID && testID + "-minus"))}
        {open && <View style={{ borderRadius: 14, backgroundColor: c.paper }}><TextInput testID={testID} accessibilityLabel={`كمية ${name}`} editable={!disabled} value={typed ?? String(value)} onChangeText={write} onBlur={() => { if (typed !== null) { setTyped(null); if (!Number(typed)) onChange(0); } }} keyboardType="number-pad" maxLength={10} {...selectWritten()} maxFontSizeMultiplier={1.2} selectionColor={c.action}
          style={{ width: 44, height: 44, padding: 0, color: c.text, textAlign: "center", fontFamily: theme.font.bold, fontWeight: "normal", fontSize: (value > 9999 ? 12 : value > 999 ? 14 : 17) * scale, fontVariant: ["tabular-nums"], ...({ outlineStyle: "none" } as object) }} /></View>}
      </Animated.View>
      <View style={{ position: "absolute", left: 0, top: 0 }}>{key("plus", addLabel && !open ? addLabel : `${open ? "زيادة" : "إضافة"} ${name}`, more, !!disabled || (value >= max && !onFull), 50, ids?.more ?? (testID && testID + "-plus"))}</View>
    </View>
  );
}

export type GoodsPart = { key: string; value: number; tone: "free" | "held" | "way" };
const partColor = (c: LeafColors, tone: GoodsPart["tone"]) => (tone === "free" ? c.action : tone === "held" ? c.accent : mix(c.info, c.bg, 0.42));
/** One amount as one strip, cut where its parts begin. */
export function GoodsStrip({ parts, label }: { parts: GoodsPart[]; label: string }) {
  const c = useLeaf(), shown = parts.filter((part) => part.value > 0);
  if (!shown.length) return null;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ flexDirection: "row-reverse", gap: 4, height: 20 }}>
      {shown.map((part) => <View key={part.key} style={{ flex: part.value, minWidth: 8, borderRadius: 7, borderBottomLeftRadius: 3, backgroundColor: partColor(c, part.tone) }} />)}
    </View>
  );
}
/** What one part of the strip is. */
export function GoodsLegend({ tone, title, note, value, onPress, testID }: { tone: GoodsPart["tone"]; title: string; note?: string; value: number; onPress?: () => void; testID?: string }) {
  const c = useLeaf(), ground = useOnGround();
  const line = (
    <>
      <View style={{ width: 20, height: 18, borderRadius: 8, borderBottomLeftRadius: 3, backgroundColor: partColor(c, tone) }} />
      <View style={{ flex: 1, minWidth: 0 }}><L>{title}</L>{!!note && <L size={13} color={c.muted}>{note}</L>}</View>
      <L size={17} weight={700}>{value.toLocaleString("en-US")}</L>
      {!!onPress && <LeafIcon name="leftArrow" size={18} color={c.field} />}
    </>
  );
  const box: ViewStyle = { ...rtlRow, gap: 13, minHeight: 52, paddingVertical: 8, paddingHorizontal: ground ? 16 : 0 };
  return onPress ? <Lit testID={testID} accessibilityRole="button" accessibilityLabel={`${title}، ${value}`} onPress={onPress} past={ground ? -5 : 10} style={box}>{line}</Lit> : <View testID={testID} accessible accessibilityLabel={`${title}، ${value}`} style={box}>{line}</View>;
}

/** What came in or went out, when, and what was with him after it. */
export function GoodsMove({ quantity, title, note, after, incoming, label }: { quantity: string; title: string; note: string; after?: number | null; incoming?: boolean; label?: string }) {
  const c = useLeaf(), ground = useOnGround(), big = isBig(useLetters());
  return (
    <View accessible accessibilityLabel={label ?? [title, quantity, note, after == null ? "" : `صار ${after}`].filter(Boolean).join("، ")} style={[rtlRow, { gap: 13, minHeight: 62, paddingVertical: 8, paddingHorizontal: ground ? 14 : 0 }]}>
      <L center size={17} weight={800} color={incoming ? c.green : c.text} style={{ minWidth: 48, writingDirection: "ltr", fontVariant: ["tabular-nums"], flexShrink: 0 }}>{quantity}</L>
      <View style={{ flex: 1, minWidth: 0 }}><L>{title}</L><L size={13} color={c.muted}>{note}</L></View>
      {after != null && <View style={[big ? { alignItems: "center" } : { ...rtlRow, gap: 5 }, { flexShrink: 0 }]}><L size={12} color={c.muted} style={{ lineHeight: undefined }}>صار</L><L weight={700} style={{ lineHeight: undefined }}>{after.toLocaleString("en-US")}</L></View>}
    </View>
  );
}

/** A thin name over the next part of a long list, and how many are in it. */
export function GoodsDivide({ title, end, strong, testID }: { title: string; end?: string; strong?: boolean; testID?: string }) {
  const c = useLeaf();
  return <View testID={testID} style={[rtlRow, { justifyContent: "space-between", gap: 10, minHeight: 40, paddingTop: 10, paddingBottom: 2 }]}><L size={strong ? 17 : 14} weight={strong ? 700 : 600} color={strong ? c.text : c.muted}>{title}</L>{!!end && <L size={14} weight={600} color={c.muted}>{end}</L>}</View>;
}

/** A kind of goods: a large picture with one word under it. */
export function GoodsKind({ image, title, note, on, onPress, label, testID, width }: { image: ImageSourcePropType; title: string; note?: string; on?: boolean; onPress: () => void; label?: string; testID?: string; width: number }) {
  const c = useLeaf();
  return (
    <Squeeze testID={testID} accessibilityRole="radio" accessibilityLabel={label ?? title} aria-checked={!!on} accessibilityState={{ checked: !!on }} onPress={onPress} style={{ width }} face={{ alignItems: "center", paddingVertical: 2 }}>
      <View style={{ width: "100%", maxWidth: 122, aspectRatio: 1.1, borderRadius: 28, borderBottomLeftRadius: 10, marginBottom: 8, boxShadow: on ? `0px 0px 0px 3px ${c.bg}, 0px 0px 0px 6px ${c.action}` : undefined }}>
        <Picture source={image} accessible={false} resizeMode="cover" style={{ width: "100%", height: "100%", borderRadius: 28, borderBottomLeftRadius: 10, backgroundColor: c.tint }} />
      </View>
      <L center weight={600} color={on ? c.primary : c.text} style={{ lineHeight: undefined }}>{title}</L>
      {!!note && <L center size={13} color={c.muted}>{note}</L>}
    </Squeeze>
  );
}
/** The kinds beside each other, as many as stand in the width. */
export function useKindWidth(inside = 0) {
  const { width } = useRoom(), room = Math.min(width, 760) - 2 * gutter(width) - inside, per = Math.max(2, Math.floor((room + 12) / 110));
  return { per, width: Math.floor((room - 12 * (per - 1)) / per) };
}

const Arrow = ({ color, wide }: { color: string; wide: number }) => <Svg width={wide} height={24} viewBox="0 0 64 24"><Path d="M61 12H6M15 4 6 12l9 8" fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
export type RoadEnd = { name: string; does: string };
/** Who hands it on and who receives it. The light side is where it is now. */
export function Road({ from, to, arrived, icon = "boxes", testID, style }: { from: RoadEnd; to: RoadEnd; /** It is with the second one. */ arrived?: boolean; icon?: string; testID?: string; style?: StyleProp<ViewStyle> }) {
  const c = useLeaf(), dew = useDew(), onLeaf = useOnLeaf(), { width } = useRoom(), big = isBig(useLetters()), narrow = width <= 345, arrow = narrow ? (big ? 26 : 38) : 60;
  const side = (x: RoadEnd, has: boolean, last: boolean) => {
    const ink = has ? (onLeaf ? c.onIvory : "#FFFFFF") : onLeaf ? "#FFFFFF" : c.text, quiet = has ? ink : onLeaf ? dew.soft : c.muted;
    return (
      <View style={[{ flex: 1, minWidth: 0, minHeight: onLeaf ? 60 : 68, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: narrow && big ? 6 : 10, borderRadius: 26 }, last ? { borderBottomRightRadius: 9 } : { borderBottomLeftRadius: 9 },
        has ? { backgroundColor: onLeaf ? c.ivory : c.leaf, boxShadow: onLeaf ? "0px 10px 20px -12px rgba(0,0,0,0.6)" : undefined } : onLeaf ? dew.face : { backgroundColor: c.wash }]}>
        <L center weight={700} size={narrow && big ? 14 : 16} color={ink} style={{ lineHeight: undefined }}>{x.name}</L>
        <View style={[rtlRow, { gap: 5 }]}>{has && <LeafIcon name={icon} size={16} color={quiet} />}<L size={13} color={quiet} style={{ opacity: has ? 0.85 : 1, lineHeight: undefined }}>{x.does}</L></View>
      </View>
    );
  };
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={`${from.name} ${from.does}، ${to.name} ${to.does}`} style={[rtlRow, { gap: 8, alignItems: "stretch", maxWidth: 480, width: "100%" }, style]}>
      {side(from, !arrived, false)}
      <View style={{ width: arrow, alignItems: "center", justifyContent: "center" }}><Arrow wide={arrow} color={onLeaf ? c.ivory : c.info} /></View>
      {side(to, !!arrived, true)}
    </View>
  );
}

/** What the leaf says about goods or an operation: how it stands in a few large words, or what a figure is and the figure, and one sentence. */
export function LeafSay({ top, label, word, figure, unit, sentence, children, testID, wordTestID }: {
  top?: React.ReactNode; label?: string; word?: string; figure?: string; unit?: string; sentence?: string; children?: React.ReactNode; testID?: string; wordTestID?: string;
}) {
  const dew = useDew(), letters = useLetters(), { width } = useRoom(), room = Math.min(width, 760) - 2 * gutter(width);
  return (
    <View testID={testID} style={{ paddingTop: 10, gap: 2 }}>
      {!!top && <View style={{ paddingBottom: 12 }}>{top}</View>}
      {!!label && <L size={17} color={dew.soft}>{label}</L>}
      {word !== undefined && <L testID={wordTestID} accessibilityRole="header" size={Math.min(34 * Math.min(letters, 1.2), room * 0.1) / letters} weight={800} color="#FFFFFF" style={{ lineHeight: undefined }}>{unbroken(word)}</L>}
      {figure !== undefined && (
        <View accessible accessibilityLabel={`${label ? label + ": " : ""}${figure} ${unit ?? ""}`} style={[rtlRow, { alignItems: "baseline", gap: 8, flexWrap: "wrap" }]}>
          <L size={Math.min((figure.length > 6 ? 47 : 56) * Math.min(letters, 1.1), (room * 1.5) / Math.max(4, figure.length)) / letters} weight={800} color="#FFFFFF" numberOfLines={1} style={{ lineHeight: undefined }}>{figure}</L>
          {!!unit && <L size={20} color={dew.soft}>{unit}</L>}
        </View>
      )}
      {!!sentence && <L color={dew.soft}>{unbroken(sentence)}</L>}
      {children}
    </View>
  );
}

export type Happened = { key: string; title: string; note?: string; more?: string };
/** What happened, the newest first. */
export function Happenings({ items, testID, style }: { items: Happened[]; testID?: string; style?: StyleProp<ViewStyle> }) {
  const c = useLeaf();
  return (
    <View testID={testID} style={style}>
      {items.map((x, i) => (
        <View key={x.key} accessible accessibilityLabel={[x.title, x.note, x.more].filter(Boolean).join("، ")} style={{ flexDirection: "row-reverse", gap: 12 }}>
          <View style={{ width: 14, alignItems: "center" }}>
            {i > 0 && <View style={{ position: "absolute", top: -10, width: 2, height: 14, borderRadius: 1, backgroundColor: c.hair }} />}
            <View style={{ marginTop: 7, width: 14, height: 12, borderRadius: 6, borderBottomLeftRadius: 2, backgroundColor: i ? c.rule : c.action }} />
          </View>
          <View style={{ flex: 1, minWidth: 0, paddingBottom: i === items.length - 1 ? 4 : 16 }}><L weight={700}>{x.title}</L>{!!x.note && <L size={14} color={c.muted}>{x.note}</L>}{!!x.more && <L size={14}>{unbroken(x.more)}</L>}</View>
        </View>
      ))}
    </View>
  );
}

/** The two amounts of a pair beside each other: what is closed and what is loose. */
export function Beside({ items }: { items: { label: string; value: string; note?: string; color?: string; testID?: string }[] }) {
  const c = useLeaf(), ground = useOnGround();
  return (
    <View style={{ flexDirection: "row-reverse", gap: 10 }}>
      {items.map((x) => (
        <View key={x.label} accessible accessibilityLabel={[x.label, x.value, x.note].filter(Boolean).join("، ")} style={{ flex: 1, minWidth: 0, backgroundColor: ground ? c.paper : c.wash, borderRadius: 24, paddingVertical: 14, paddingHorizontal: 18 }}>
          <L size={13} color={c.muted}>{x.label}</L><L testID={x.testID} size={30} weight={800} color={x.color} style={{ lineHeight: undefined }}>{x.value}</L>{!!x.note && <L size={13} color={c.muted}>{x.note}</L>}
        </View>
      ))}
    </View>
  );
}
