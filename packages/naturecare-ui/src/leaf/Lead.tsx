// What stands on the green leaf, over the paper: the order in his hands with its large number, what he takes there, a word that asks for his
// eye, and the act that comes next. The round, the order's own page, his account and a parcel all speak with these.
import React from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import { rtlRow } from "../internal";
import { Amount } from "./Amount";
import { SvgXml } from "react-native-svg";
import { DewButton, LeafButton, type LeafButtonProps } from "./Button";
import { useLeaf } from "./colors";
import { useRoom, useThumbRow } from "./frame";
import { useUITheme } from "../theme";
import { POUNDS, airUnder, sizeInLines, sizeWithin, tied, widthOf } from "./figures";
import { useDew } from "./Ground";
import { Name, type NameParts } from "./Numbers";
import { Squeeze } from "./press";
import { gutter, leaf } from "./shape";
import { usePageMove } from "./pageMove";
import { L, LeafIcon, useLetters } from "./text";
import { Goes } from "./Travel";

const wide = (width: number) => Math.min(width, 600);
/** Sizes of the leaf follow the user's letters only as far as the phone's width carries them. */
export function useLeadSizes() {
  const { width, height } = useRoom(), letters = useLetters(), w = wide(width), low = height <= 700;
  /** `size` at the user's letters, never wider than `share` of the page. The text enlarges itself, so the letters are taken out again. */
  const at = (size: number, share: number, most = 9) => Math.min(size * Math.min(letters, most), w * share) / letters;
  return { w, low, letters, at, room: w - gutter(width) * 2, narrow: width <= 345 };
}

/** What stands in the lead beside the number, the name and the amount: those travel when an order opens, this comes when they have arrived. */
export function LeadRest({ style, children, ...props }: React.ComponentProps<typeof View>) {
  const rest = usePageMove()?.rest;
  return <Animated.View {...props} style={[style, rest && { opacity: rest.seen, transform: [{ translateY: rest.y }] }]}>{children}</Animated.View>;
}

/** Where he goes: the building, who else is there, and its map. */
export function LeadPlace({ title, sub, end, gold }: { title: string; sub?: string; end?: React.ReactNode; /** His time there is near, or has gone by. */ gold?: string }) {
  const dew = useDew(), { low } = useLeadSizes();
  return (
    <View style={[rtlRow, { gap: 10, minHeight: low ? 44 : 48, marginTop: low ? 4 : 12 }]}>
      <View style={[rtlRow, { flex: 1, minWidth: 0, columnGap: 10, rowGap: 0, flexWrap: "wrap" }]}>
        <L size={17} weight={700} color="#FFFFFF" numberOfLines={2}>{title}</L>
        {gold ? <L size={15} weight={700} color={dew.gold}>{gold}</L> : !!sub && <L size={15} color={dew.soft}>{sub}</L>}
      </View>
      {end}
    </View>
  );
}

/** The order and its customer: the number he reads from the bag, the name, and where in the building. */
export function LeadWho({ no, name, lines, small }: { no: string | number; name: NameParts | string; lines: (string | null | undefined | false)[]; /** Under them, quieter. */ small?: string | null }) {
  const dew = useDew(), { at, low, w, room, letters } = useLeadSizes(), long = String(no).length > 3, number = long ? Math.min(62, w * 0.16) : Math.min(low ? 80 : 96, w * (low ? 0.22 : 0.255));
  // A name of four or five words comes down a little instead of standing one word a line beside the number.
  const beside = room - 15 - widthOf(String(no)) * number, size = sizeInLines(typeof name === "string" ? name : name.join(""), beside, 2, at(25, 0.084), 19, letters);
  const shown = lines.filter(Boolean) as string[], quiet = letters > 1.3 ? 15 : 16;
  // An address in the customer's own words can be long: past three lines beside the number it takes the whole width under it.
  const under = widthOf(shown.join(" ")) * quiet * letters > beside * 3;
  const words = <LeadRest>
    {shown.map((line, i) => <L key={i} size={quiet} color={dew.soft} style={{ lineHeight: undefined }}>{tied(line)}</L>)}
    {!!small && <L size={14} color={dew.soft} style={{ lineHeight: undefined }}>{small}</L>}
  </LeadRest>;
  return (
    <View style={{ paddingTop: low ? 2 : 8 }}>
      <View style={[rtlRow, { gap: 15, alignItems: "center" }]}>
        <Goes part="no" px={number} edge="center" style={{ flexShrink: 0 }}><L selectable={false} allowFontScaling={false} weight={800} color="#FFFFFF" numberOfLines={1} style={{ flexShrink: 0, fontSize: number, lineHeight: number * (long ? 1.2 : 1.02), writingDirection: "ltr" }}>{String(no)}</L></Goes>
        <View style={{ flex: 1, minWidth: 0 }}><Goes part="name" px={size * letters}><Name parts={name} size={size} weight={800} color="#FFFFFF" /></Goes>{!under && <View style={{ marginTop: airUnder(name, size) }}>{words}</View>}</View>
      </View>
      {under && <View style={{ marginTop: Math.max(low ? 2 : 6, airUnder(name, size)) }}>{words}</View>}
    </View>
  );
}

/** One line that asks for his eye: a note of the customer, a climb, something that changed. */
export function LeadSay({ icon, children, gold, strong = true, testID }: { icon: string; children: React.ReactNode; gold?: boolean; strong?: boolean; testID?: string }) {
  const dew = useDew(), { low } = useLeadSizes();
  return (
    <LeadRest testID={testID} style={[rtlRow, { gap: 10, paddingTop: low ? 6 : 12, alignItems: "flex-start" }]}>
      <View style={{ paddingTop: 3 }}><LeafIcon name={icon} size={gold ? 17 : 20} color={dew.gold} /></View>
      <L size={15} weight={strong && !gold ? 600 : 400} color={gold ? dew.gold : "#FFFFFF"} style={{ flex: 1 }}>{children}</L>
    </LeadRest>
  );
}

/** What he takes there: a figure he can read at arm's length, or the plain word that there is none, and why. */
export function LeadMoney({ word, value, hidden, currency = POUNDS, onShow, instead, why, name, size = 47, share = 0.13, testID, end }: {
  /** Before the figure: «حصّل». */ word?: string; value?: number; hidden?: boolean; currency?: string; /** He keeps amounts to himself: this shows this one. */ onShow?: () => void;
  /** Said in place of a figure. */ instead?: string; why?: string; name?: string; size?: number; share?: number; testID?: string; end?: React.ReactNode;
}) {
  const dew = useDew(), { at, low, w, letters, room } = useLeadSizes(), grown = Math.min(letters, 1.2), digits = String(Math.abs(Math.round(value ?? 0))).length;
  const long = digits > 6 ? 0.89 : 1, big = Math.min(size * long, (w * share * long) / grown);
  if (instead) return (
    <LeadRest testID={testID} style={{ paddingTop: low ? 6 : 12, flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "baseline", columnGap: 10 }}>
      <L size={at(36, 0.1, 1.2)} weight={800} color="#FFFFFF" style={{ lineHeight: undefined }}>{instead}</L>
      {!!why && <L size={17} color={dew.soft}>{why}</L>}
    </LeadRest>
  );
  return (
    <View style={[rtlRow, { gap: 10, paddingTop: low ? 6 : 12, flexWrap: "wrap" }]}>
      <View testID={testID} style={[rtlRow, { gap: 8, alignItems: "baseline", flexShrink: 1 }]}>
        {!!word && <LeadRest><L size={17} color="#FFFFFF">{word}</L></LeadRest>}
        {hidden && !!onShow ? <LeafButton kind="dew" size="small" icon="eye" label="أظهر المبلغ" onPress={onShow} style={{ marginRight: word ? 4 : 0 }} /> : <Amount value={value ?? 0} hidden={hidden} currency={currency} size={big} room={room - (word ? 62 * letters : 0) - (end ? 62 : 0)} weight={800} color="#FFFFFF" quietColor="#FFFFFF" name={name ?? word} goes />}
      </View>
      {end}
    </View>
  );
}

/** A page of the leaf that has no order to show: what is so, why, and the way on. */
export function LeadTitle({ title, text, testID }: { title: string; text?: string; testID?: string }) {
  const dew = useDew(), { at, low } = useLeadSizes();
  return (
    <View testID={testID} style={{ paddingTop: low ? 12 : 22, paddingHorizontal: 2 }}>
      <L accessibilityRole="header" size={at(33, 0.104)} weight={800} color="#FFFFFF" style={{ lineHeight: undefined }}>{title}</L>
      {!!text && <L size={17} color={dew.soft} style={{ marginTop: 6, maxWidth: 420 }}>{text}</L>}
    </View>
  );
}

/** What comes next, on ivory, and beside it the one act he may want before it. */
export function LeadAct({ side, children, ...button }: LeafButtonProps & { side?: { icon: string; label: string; onPress: () => void; testID?: string; disabled?: boolean } | null; children?: React.ReactNode }) {
  const { low } = useLeadSizes(), flexDirection = useThumbRow();
  return (
    <View style={{ flexDirection, gap: 12, paddingTop: low ? 12 : 18, alignItems: "center" }}>
      <LeafButton kind="ivory" size="large" {...button} style={[{ flex: 1 }, button.style]} />
      {!!side && <DewButton icon={side.icon} label={side.label} onPress={side.onPress} testID={side.testID} disabled={side.disabled} size={62} />}
      {children}
    </View>
  );
}

export type BagLook = "ready" | "fix" | "stop" | "none";
/** The bags of the round as leaves on the leaf: a full one is lit, one that needs him has a golden edge, one not begun is dew. */
export function LeadBags({ bags }: { bags: { key: string; no: string | number; look: BagLook; word?: string; label: string; onPress: () => void; testID?: string }[] }) {
  const c = useLeaf(), { width, height } = useRoom(), letters = useLetters(), scale = useUITheme().textScale ?? 1, room = Math.min(width, 760) - gutter(width) * 2;
  const gap = width <= 350 ? 8 : 10, columns = width <= 350 ? 4 : Math.max(4, Math.floor((room + gap) / (Math.max(66, 62 * letters) + gap))), side = Math.floor((room - gap * (columns - 1)) / columns), high = (width <= 350 || height <= 700 ? 52 : 58) * Math.min(1.35, Math.max(1, letters));
  const flat = c.art === "flat";
  return (
    <View accessibilityLabel="أكياس اليوم" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap, paddingTop: height <= 700 ? 10 : 18, paddingBottom: 4 }}>
      {bags.map((bag) => {
        const ready = bag.look === "ready", long = String(bag.no).length > 3, ink = ready ? c.onIvory : bag.look === "fix" ? c.gold : bag.look === "stop" ? "rgba(255,255,255,0.72)" : "#FFFFFF";
        return (
          <Squeeze key={bag.key} testID={bag.testID} accessibilityRole="button" accessibilityLabel={bag.label} onPress={bag.onPress} to={0.94} style={{ width: side }}
            face={[{ minHeight: high, alignItems: "center", justifyContent: "center", backgroundColor: ready ? c.ivory : flat ? "transparent" : bag.look === "stop" ? "rgba(120,20,10,0.42)" : "rgba(255,255,255,0.1)",
              boxShadow: ready ? "0px 8px 16px -8px rgba(0,0,0,0.55)" : `inset 0px 0px 0px ${bag.look === "fix" || flat ? 2 : 1}px ${bag.look === "fix" ? c.gold : flat ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.28)"}` }, leaf("key")]}>
            <L selectable={false} weight={700} size={sizeWithin(widthOf(String(bag.no)), side - 10, long ? 20 : 25, scale * Math.min(1.15, letters / scale))} color={ink} maxFontSizeMultiplier={1.15} numberOfLines={1} style={{ lineHeight: undefined, writingDirection: "ltr", marginBottom: bag.word ? -4 : 0 }}>{String(bag.no)}</L>
            {!!bag.word && <L selectable={false} weight={600} size={12.5} color={ink} maxFontSizeMultiplier={1.15} numberOfLines={1} style={{ lineHeight: undefined }}>{bag.word}</L>}
          </Squeeze>
        );
      })}
    </View>
  );
}

/** What it all comes to, on the paper: its name, what is left out of it, and the figure. Pressing says how it was reached. */
export function SumRow({ title, note, value, hidden, currency = POUNDS, onPress, testID, style }: { title: string; note?: string; value: number; hidden?: boolean; currency?: string; onPress?: () => void; testID?: string; style?: StyleProp<ViewStyle> }) {
  const c = useLeaf(), { width } = useRoom();
  const inside = (
    <>
      <View style={{ flex: 1, minWidth: 0 }}>
        <L weight={700}>{title}</L>
        {!!note && <L size={14} color={c.muted} style={{ lineHeight: undefined, marginTop: 2 }}>{note}</L>}
      </View>
      <Amount value={value} hidden={hidden} currency={currency} size={22} room={Math.min(width, 600) * 0.5} weight={800} color={c.text} name={title} />
    </>
  );
  const box: ViewStyle = { ...rtlRow, gap: 12, minHeight: 60, paddingVertical: 14, marginTop: 10 };
  return onPress ? <Squeeze testID={testID} accessibilityRole="button" onPress={onPress} accessibilityLabel={[title, note].filter(Boolean).join("، ")} style={style} face={box}>{inside}</Squeeze> : <View testID={testID} style={[box, style]}>{inside}</View>;
}

export type BranchLeaf = { key: string; state: "done" | "now" | "stop" | "left" };
const LEAF_PATH = "M0 0C1.4-7.4 8.4-13.4 19-14 18.6-5 11.6 1.2 0 0Z", BRANCH = 340;
/** The branch of the day: a leaf for each order, lit when it is delivered; the customer he is on his way to is the light one. */
export function LeadBranch({ leaves, label }: { leaves: BranchLeaf[]; label: string }) {
  const c = useLeaf(), { room } = useLeadSizes(), n = leaves.length;
  if (!n) return null;
  const gap = Math.min(44, (BRANCH - 24) / n), size = Math.max(0.66, Math.min(1.2, gap / 20)), x = (k: number) => BRANCH - 7 - gap * k, y = (v: number) => 23 + 2.6 * Math.sin(v / 38), points: string[] = [];
  for (let v = BRANCH; v >= x(n - 1) - 12; v -= 6) points.push(`${v} ${y(v).toFixed(1)}`);
  const look = { done: 'fill="#C8F27C"', now: `fill="${c.ivory}"`, left: 'fill="#FFFFFF" fill-opacity="0.3" stroke="#FFFFFF" stroke-opacity="0.5" stroke-width="0.8"', stop: 'fill="none" stroke="#FFD6BE" stroke-opacity="0.9" stroke-width="1.3" stroke-dasharray="2.4 2.2"' };
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BRANCH} 46"><path d="M${points.join("L")}" fill="none" stroke="#FFFFFF" stroke-opacity="0.62" stroke-width="1.6" stroke-linecap="round"/>${leaves.map((leaf, k) => { const z = size * (leaf.state === "now" ? 1.24 : 1); return `<path ${look[leaf.state]} d="${LEAF_PATH}" transform="translate(${x(k).toFixed(1)} ${y(x(k)).toFixed(1)}) scale(${(-z).toFixed(2)} ${((k % 2 ? -1 : 1) * z).toFixed(2)}) rotate(-12)"/>`; }).join("")}</svg>`;
  return <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ marginTop: 12, marginBottom: -6, marginHorizontal: -4 }}><SvgXml xml={xml} width={room + 8} height={((room + 8) * 46) / BRANCH} /></View>;
}

/** What he does about the one on the leaf, as drops of dew with their names under them. */
export function LeadKeys({ items, label = "أفعال سريعة" }: { items: ({ icon: string; label: string; name?: string; onPress: () => void; on?: boolean; disabled?: boolean; testID?: string } | false | null | undefined)[]; label?: string }) {
  const { narrow, low } = useLeadSizes(), size = narrow || low ? 50 : 54;
  return (
    <LeadRest accessibilityLabel={label} style={{ flexDirection: "row-reverse", justifyContent: "space-between", paddingTop: low ? 12 : 18 }}>
      {items.filter((item) => !!item).map((item) => item && (
        <View key={item.icon} style={{ flex: 1, minWidth: 0, alignItems: "center", gap: 6 }}>
          <DewButton icon={item.icon} label={item.name ?? item.label} onPress={item.onPress} on={item.on} disabled={item.disabled} size={size} testID={item.testID} />
          <L size={14} center color="#FFFFFF" numberOfLines={1} accessible={false} importantForAccessibility="no" style={{ lineHeight: undefined, opacity: item.disabled ? 0.6 : 1 }}>{item.label}</L>
        </View>
      ))}
    </LeadRest>
  );
}
