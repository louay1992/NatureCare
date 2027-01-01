// The number on the bag, wherever it stands: beside a customer's name in a list, on a leaf of its own when he looks for the bag in his hand,
// and the keys he types it with. One order, one line: its number, who it goes to, where, and what he takes there.
import React from "react";
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { rtlRow } from "../internal";
import { useUITheme } from "../theme";
import { useLeaf, type LeafColors } from "./colors";
import { crowds, sizeWithin, widthOf } from "./figures";
import { evenShare, useRoom } from "./frame";
import { GroundToneProvider, LeafGround, type GroundTone } from "./Ground";
import { OnLeafProvider } from "./onLeaf";
import { Lit, Rise, Squeeze, useRise } from "./press";
import { gutter, leaf, type LeafSize } from "./shape";
import { useOnGround } from "./Rows";
import { L, LeafIcon, useLetters } from "./text";
import { Goes } from "./Travel";

/** How the number stands: with him, to be delivered without money, stopped, waiting, done, no longer his; `now` is the one in his hand. */
export type NumberTone = "" | "now" | "free" | "stop" | "wait" | "done" | "off";
/** The ground and the ink of a number leaf in each state. */
export const stubInk = (c: LeafColors, tone: NumberTone) => tone === "now" ? { ground: c.action, ink: "#FFFFFF" } : tone === "free" ? { ground: c.infoFill, ink: c.info } : tone === "stop" ? { ground: c.redFill, ink: c.red }
  : tone === "wait" ? { ground: c.warnFill, ink: c.warn } : tone === "done" ? { ground: c.greenFill, ink: c.green } : tone === "off" ? { ground: c.wash, ink: c.muted } : { ground: c.tint, ink: c.primary };

/** A name of which one part is what tells it from another customer's: that part is drawn with the gold of the leaf under it. */
export type NameParts = readonly [string, string, string];
export function Name({ parts, size, weight = 700, color, lines, center, style }: { parts: NameParts | string; size: number; weight?: 600 | 700 | 800; color?: string; lines?: number; center?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = useLeaf();
  if (typeof parts === "string") return <L center={center} size={size} weight={weight} color={color} numberOfLines={lines} style={style as never}>{parts}</L>;
  const [before, own, after] = parts, big = size > 20;
  // The line stands clear of the letters and is not cut by their tails; a phone that cannot colour it draws it in the colour of the name.
  const line = Platform.OS === "web" ? { textDecorationThickness: big ? 3.5 : 3, textUnderlineOffset: big ? 8 : 6, textDecorationSkipInk: "none" } : null;
  return <L center={center} size={size} weight={weight} color={color} numberOfLines={lines} style={style as never}>{before}<L size={size} weight={weight} color={color} style={{ ...line as object, textDecorationLine: "underline", textDecorationColor: c.accent, textDecorationStyle: "solid" }}>{own}</L>{after}</L>;
}

/** The leaf with a number. With `onPress` it is a way of its own, straight to the customer. */
export function Stub({ no, tone = "", dense, onPress, label, testID }: { no: string | number; tone?: NumberTone; dense?: boolean; onPress?: () => void; label?: string; testID?: string }) {
  const c = useLeaf(), { width } = useRoom(), text = String(no), long = text.length > 3, onGround = useOnGround(), { ground, ink } = !tone && onGround ? { ground: c.bg, ink: c.primary } : stubInk(c, tone);
  const [w, h] = dense ? [52, 44] : width <= 345 ? [52, 46] : [width <= 374 ? 54 : 58, 50];
  const letters = useLetters(), scale = useUITheme().textScale ?? 1, enlarged = scale * Math.min(1.15, letters / scale);
  const most = dense ? (long ? 16.5 : 20) : long ? (text.length > 4 ? 15.5 : 18.5) : width <= 345 ? 21 : 23;
  const size = sizeWithin(widthOf(text), w - 6, most, enlarged);
  const face: StyleProp<ViewStyle> = [{ width: w, height: h, alignItems: "center", justifyContent: "center", backgroundColor: ground }, leaf(dense ? "chip" : "key")];
  const number = <L selectable={false} weight={700} size={size} color={ink} maxFontSizeMultiplier={1.15} numberOfLines={1} style={{ writingDirection: "ltr", lineHeight: undefined, fontVariant: ["tabular-nums"] }}>{text}</L>;
  const inside = <Goes part="no" px={size * enlarged} edge="center">{number}</Goes>;
  return <Goes part="leaf">{onPress ? <Squeeze testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }} to={0.94} face={face}>{inside}</Squeeze> : <View style={face}>{inside}</View>}</Goes>;
}

/** What else is to be known about the order, under its place: a change, a time, something missing. */
export type OrderLine = { icon: string; text: React.ReactNode; tone?: "warn" | "quiet" | "bad" | "info"; key?: string };
export type OrderRowProps = {
  no: string | number; name: NameParts | string; place?: string; /** What he takes there, or the word that stands for it. */ amount?: string; /** What he does with it, small before it: «حصّل», «أعطه». */ amountWord?: string; amountColor?: string;
  tone?: NumberTone; lines?: OrderLine[]; /** In the dense view: signs beside the amount instead of lines. */ marks?: React.ReactNode; dense?: boolean; done?: boolean; tools?: React.ReactNode; /** Inside the line, under its words: what is in it. */ extra?: React.ReactNode; /** Under the line, beside its number: its own buttons. */ children?: React.ReactNode;
  onPress?: () => void; onLongPress?: () => void; /** The finger has stayed long enough: a tick. */ onHeld?: () => void; onNumber?: () => void; label?: string; testID?: string; selected?: boolean; style?: StyleProp<ViewStyle>;
};
/** One order, one line of the page. Pressing it opens the order; its number goes straight to the customer. */
export function OrderRow({ no, name, place, amount, amountWord, amountColor, tone = "", lines, marks, dense, done, tools, extra, children, onPress, onLongPress, onHeld, onNumber, label, testID, selected, style }: OrderRowProps) {
  const rise = useRise(), c = useLeaf(), { width } = useRoom(), letters = useLetters(), gap = width <= 345 ? 8 : width <= 374 ? 11 : 14;
  // Large letters on a narrow phone, or an amount of ten figures: it goes under the name instead of breaking it.
  const stub = dense || width <= 345 ? 52 : width <= 374 ? 54 : 58, room = width - gutter(width) * 2 - stub - gap - (tools ? 52 : 0);
  const under = !!amount && (letters * 345 > width * 1.12 || (!dense && crowds(amount, 17 * letters, room)));
  const money = !!amount && <L size={17} weight={700} color={amountColor ?? (tone === "stop" ? c.red : tone === "wait" ? c.warn : tone === "free" ? c.info : tone === "done" ? c.green : tone === "off" ? c.muted : c.text)} end={!under} style={{ flexShrink: 0, minWidth: under ? 0 : 74, fontVariant: ["tabular-nums"] }}>{!!amountWord && <L size={13} weight={600} color={c.muted}>{amountWord + "\u00a0"}</L>}{amount}</L>;
  const words = (
    <View style={{ flex: 1, minWidth: 0 }}>
      <View style={[rtlRow, { alignItems: "flex-start", gap: 8 }]}>
        <Goes part="name" px={17 * letters} style={{ flex: 1, minWidth: 0 }}><Name parts={name} size={17} color={done ? c.muted : c.text} lines={dense ? 1 : undefined} /></Goes>
        {marks}
        {!under && !!money && <Goes part="amount" px={17 * letters} edge="left" say={amount} style={{ flexShrink: 0 }}>{money}</Goes>}
      </View>
      {/* A ledger stays a line an order: the whole address is in its page. */}
      {!!place && <L size={14} color={c.muted} numberOfLines={dense ? 1 : undefined}>{place}</L>}
      {under && money}
      {lines?.map((line, i) => {
        const ink = line.tone === "quiet" ? c.muted : line.tone === "bad" ? c.red : line.tone === "info" ? c.info : c.warn;
        return <View key={line.key ?? i} style={[rtlRow, { gap: 6, alignItems: "flex-start", marginTop: 3 }]}><View style={{ paddingTop: 3 }}><LeafIcon name={line.icon} size={17} color={ink} /></View><L size={14} weight={line.tone === "quiet" ? 400 : 600} color={ink} style={{ flex: 1 }}>{line.text}</L></View>;
      })}
      {extra}
    </View>
  );
  const row: StyleProp<ViewStyle> = [rtlRow, { gap, minHeight: dense ? 58 : 72, paddingVertical: dense ? 5 : 11, alignItems: dense ? "center" : "flex-start" }];
  const number = <Stub no={no} tone={tone} dense={dense} onPress={onNumber} label={`الطلب ${no}، عند الزبون مباشرة`} testID={testID && onNumber ? testID + "-number" : undefined} />;
  const inside = <>{number}{words}</>, box: StyleProp<ViewStyle> = { flex: 1, minWidth: 0 };
  // Its number is a button of its own, so the line lies under both as a sister, not around them: a reader and a keyboard reach each one.
  const main = onPress && onNumber
    ? <View style={box}>
        <Lit testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress} onLongPress={onLongPress} onHeld={onHeld} rise={rise} delayLongPress={400} past={8} shape="small" ground={c.wash} style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}>{null}</Lit>
        <View pointerEvents="box-none" style={row}>{number}<View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={{ flex: 1, minWidth: 0 }}>{words}</View></View>
      </View>
    : onPress
    ? <Lit testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress} onLongPress={onLongPress} onHeld={onHeld} rise={rise} delayLongPress={400} past={8} shape="small" ground={c.wash} style={[row, { flex: 1, minWidth: 0 }]}>{inside}</Lit>
    : <View testID={testID} accessible={!onNumber} accessibilityLabel={label} style={[row, { flex: 1, minWidth: 0 }]}>{inside}</View>;
  return (
    <Rise by={rise} style={style}>
      {selected && <View pointerEvents="none" style={[{ position: "absolute", top: 2, bottom: 2, left: -8, right: -8, backgroundColor: c.wash }, leaf("small")]} />}
      <View style={[rtlRow, { gap: 4 }]}>{main}{tools}</View>
      {!!children && <View style={{ paddingRight: stub + gap, paddingBottom: 6 }}>{children}</View>}
    </Rise>
  );
}

/** A card cut from the green leaf: the one thing in his hand, on a page or in a window. */
export function LeafCard({ tone = "", children, size = "hold", style, testID }: { tone?: GroundTone; children: React.ReactNode; size?: LeafSize; style?: StyleProp<ViewStyle>; testID?: string }) {
  const c = useLeaf();
  return (
    <View testID={testID} style={[{ boxShadow: "0px 18px 34px -20px rgba(6,60,30,0.9)", backgroundColor: c.leaf }, leaf(size)]}>
      <GroundToneProvider value={tone}><OnLeafProvider value>
        <View style={[{ overflow: "hidden", backgroundColor: c.leaf }, leaf(size)]}><LeafGround tone={tone} /><View style={[{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16, gap: 14 }, style]}>{children}</View></View>
      </OnLeafProvider></GroundToneProvider>
    </View>
  );
}

/** A bag he may be holding: its number alone, as large as the leaf allows, and at most one word. */
export function BagLeaf({ no, tone = "", word, room, faded, wide, low, onPress, label, testID }: {
  no: string | number; tone?: NumberTone; word?: string; /** Others in the row have a word: the numbers stay on one line. */ room?: boolean; /** What he typed does not begin like it. */ faded?: boolean;
  /** Its width, when it stands in a row that moves. */ wide?: number; low?: boolean; onPress: () => void; label: string; testID?: string;
}) {
  const c = useLeaf(), letters = useLetters(), text = String(no), now = tone === "now", { ground, ink } = stubInk(c, tone);
  return (
    <Squeeze testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={faded} to={0.94} style={wide ? { width: wide } : evenShare()}
      face={[{ minHeight: wide ? 62 : (low ? 66 : 74) * Math.min(letters, 1.3), alignItems: "center", justifyContent: "center", paddingBottom: room ? 14 * letters : 0, backgroundColor: ground, overflow: "hidden", opacity: faded ? 0.28 : 1, transform: faded ? [{ scale: 0.9 }] : undefined }, leaf("body"), now && !faded && { boxShadow: "0px 10px 20px -12px rgba(6,60,30,0.8)" }]}>
      {now && c.art !== "flat" && <LeafGround tone="" />}
      <L selectable={false} weight={800} size={text.length > 4 ? 20 : text.length > 3 ? 24 : 29} color={ink} maxFontSizeMultiplier={1.2} numberOfLines={1} style={{ writingDirection: "ltr", lineHeight: undefined, fontVariant: ["tabular-nums"] }}>{text}</L>
      {!!word && <L selectable={false} weight={700} size={13} color={ink} numberOfLines={1} style={{ position: "absolute", bottom: 6 }}>{word}</L>}
    </Squeeze>
  );
}

/** The keys he types a number with: large, for a thumb, in the order of a phone. */
export function NumberPad({ onKey, onDelete, onClear, low, extra }: { onKey: (digit: string) => void; onDelete: () => void; onClear: () => void; low?: boolean; /** Another key in place of «clear». */ extra?: { icon?: string; text?: string; label: string; onPress: () => void } }) {
  const c = useLeaf(), room = useRoom(), height = low ? 50 : 56;
  // On a phone that lies on its side four rows of keys do not fit: they stand in two.
  const flat = room.height < 480 && room.width >= 480;
  const key = (name: string, inside: React.ReactNode, press: () => void) => (
    <Pressable key={name} accessibilityRole="button" accessibilityLabel={name} onPress={press} style={({ pressed }) => [{ width: flat ? "15%" : "31.5%", flexGrow: 1, minHeight: height, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.tint : c.wash }, leaf("body")]}>{inside}</Pressable>
  );
  const digit = (d: string) => key(d, <L selectable={false} weight={600} size={25} color={c.text} style={{ lineHeight: undefined }}>{d}</L>, () => onKey(d));
  const other = extra ? key(extra.label, extra.text ? <L selectable={false} weight={600} size={20}>{extra.text}</L> : <LeafIcon name={extra.icon ?? "x"} color={c.text} />, extra.onPress) : key("امسح كل الأرقام", <LeafIcon name="x" color={c.text} />, onClear);
  const back = key("احذف رقماً", <LeafIcon name="bksp" color={c.text} />, onDelete);
  const rows = flat ? [[..."123456"].map(digit), [..."7890"].map(digit).concat(other, back)] : [[..."123"].map(digit), [..."456"].map(digit), [..."789"].map(digit), [other, digit("0"), back]];
  return (
    // Keys stand as on every phone, from the left, also here.
    <View style={{ gap: 8, direction: "ltr" }}>
      {rows.map((row, i) => <View key={i} style={{ flexDirection: "row", gap: 8 }}>{row}</View>)}
    </View>
  );
}
