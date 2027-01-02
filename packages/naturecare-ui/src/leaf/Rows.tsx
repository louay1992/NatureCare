// The parts every inner page is laid out with (the captain app's design, approved 29 December 2026). A surface is for one thing: a bill,
// the bag, a custody. An act or a place is a line on the paper itself: its icon stands on a leaf when it can be pressed, bare when it only
// tells. Nothing has an outline, and nothing is ruled off but a total.
import React, { createContext, useContext, useState } from "react";
import { StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import { rtlRow } from "../internal";
import { toneOf, useLeaf, type LeafTone } from "./colors";
import { widthOf } from "./figures";
import { evenShare, useRoom } from "./frame";
import { Glide } from "./Glide";
import { Mark, type MarkKind } from "./Marks";
import { Picture } from "./Picture";
import { Lit, Squeeze } from "./press";
import { NOTE, PANEL, isBig, leaf } from "./shape";
import { L, LeafIcon, useLetters } from "./text";

/** True inside a surface: lines keep their words off its edges, and what is raised on it takes the paper's colour. */
const OnGround = createContext(false);
export const useOnGround = () => useContext(OnGround);
export function Ground({ children, style, testID, glides }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string; /** In a list whose lines glide, what this one is there: the lines on it come from where they stood, and it comes up under them. */ glides?: string }) {
  const c = useLeaf(), plate: ViewStyle = { backgroundColor: c.wash, borderRadius: PANEL };
  return <OnGround.Provider value><View testID={testID} style={[!glides && plate, style]}>{!!glides && <Glide id={glides} style={StyleSheet.absoluteFill}><View style={[plate, { flex: 1 }]} /></Glide>}{children}</View></OnGround.Provider>;
}

/** The name of a part of the page, and what stands at its end (a count, a link). */
export function Section({ title, end, first, tight, style, testID }: {
  title: string; end?: React.ReactNode; /** The first on its page or window: nothing above it. */ first?: boolean; /** After lines with icons, which bring their own air. */ tight?: boolean;
  style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const c = useLeaf();
  return (
    <View testID={testID} style={[rtlRow, { justifyContent: "space-between", gap: 12, minHeight: 44, marginTop: first ? 0 : tight ? 14 : 24, flexWrap: "wrap" }, style]}>
      <L accessibilityRole="header" size={17} weight={700}>{title}</L>
      {typeof end === "string" ? <L size={14} color={c.muted}>{end}</L> : end}
    </View>
  );
}

/** Lines under each other: on the paper, or (`ground`) on a surface of their own. */
export function Rows({ children, ground, style, testID, label, role }: {
  children: React.ReactNode; ground?: boolean; style?: StyleProp<ViewStyle>; testID?: string; label?: string; role?: "radiogroup" | "list";
}) {
  const c = useLeaf();
  const inner = <View testID={testID} accessibilityLabel={label} role={role} style={[ground && { backgroundColor: c.wash, borderRadius: PANEL, paddingVertical: 5, overflow: "hidden" }, style]}>{children}</View>;
  return ground ? <OnGround.Provider value>{inner}</OnGround.Provider> : <OnGround.Provider value={false}>{inner}</OnGround.Provider>;
}

/** The leaf an icon stands on, or the bare icon where nothing is asked. */
export function IconTile({ icon, tone, bare }: { icon: string; tone?: LeafTone; bare?: boolean }) {
  const c = useLeaf(), on = useOnGround(), t = toneOf(c, tone);
  return <View style={[{ width: 48, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: bare ? "transparent" : !tone || tone === "plain" ? (on ? c.paper : c.tint) : t.fill }, leaf("key")]}><LeafIcon name={icon} size={22} color={t.ink} /></View>;
}

/** Something here is not kept yet: a small golden leaf after its name. */
export function Petal({ label }: { label?: string }) {
  const c = useLeaf();
  return <View accessible={!!label} accessibilityLabel={label} style={{ width: 11, height: 10, borderRadius: 5, borderBottomLeftRadius: 2, backgroundColor: c.accent, flexShrink: 0 }} />;
}

export type RowProps = {
  title: string;
  /** What the golden leaf after its name says: a change that is not kept yet. */
  dot?: string;
  note?: string;
  icon?: string;
  /** What the icon's leaf says: needs him, stopped, good, a word. */
  tone?: LeafTone;
  image?: ImageSourcePropType;
  /** A small drawing in place of the icon. */ art?: React.ReactNode;
  /** At the end of the line: a figure (its currency is said once, beside the total), a state, a small control. */
  end?: React.ReactNode;
  onPress?: () => void;
  /** Its name for a screen reader, when the words alone do not say what pressing does. */
  label?: string;
  hint?: string;
  /** A choice: what stands at the end, and whether it is on. */
  mark?: MarkKind;
  on?: boolean;
  disabled?: boolean;
  /** A line that opens a page, on a surface where no icon says so. */
  chevron?: boolean;
  /** A line that opens what is under it: whether it is open. */
  expanded?: boolean;
  titleColor?: string; noteColor?: string;
  /** Under the words, inside the line. */
  children?: React.ReactNode;
  testID?: string; style?: StyleProp<ViewStyle>;
  numberOfLines?: number;
};

/** One line: what it is, one small line about it, and what stands at its end. */
export function Row({ title, dot, note, icon, tone, image, art, end, onPress, label, hint, mark, on, disabled, chevron, expanded, titleColor, noteColor, children, testID, style, numberOfLines }: RowProps) {
  const c = useLeaf(), ground = useOnGround(), big = isBig(useLetters()), { width } = useRoom();
  // A picture that does not come (no line, a link that died) leaves its place to its kind, or to the icon where one was given.
  const [lost, setLost] = useState(false), picture = !!image && !(lost && !!icon);
  const under = big && end != null && !!note;
  const small = note ? <L size={13} color={noteColor ?? c.muted} style={{ marginTop: 3, lineHeight: undefined }}>{note}</L> : null;
  const words = (
    <View style={{ flex: 1, minWidth: 0 }}>
      {dot ? <View style={[rtlRow, { gap: 8 }]}><L weight={600} color={titleColor} numberOfLines={numberOfLines} style={{ flexShrink: 1 }}>{title}</L><Petal /></View> : <L weight={600} color={titleColor} numberOfLines={numberOfLines}>{title}</L>}
      {under && width <= 345 ? <View style={{ alignItems: "flex-end", marginTop: 2 }}>{ending(end)}</View> : null}
      {!under && small}
      {children}
    </View>
  );
  const body = (
    <>
      {art ? art : picture ? <Picture source={image} onError={() => setLost(true)} style={[{ width: 48, height: 48, backgroundColor: c.tint }, leaf("tile")]} accessibilityIgnoresInvertColors /> : icon ? <IconTile icon={icon} tone={tone} bare={!onPress && !tone} /> : null}
      {words}
      {under && width <= 345 ? null : ending(end)}
      {mark && <Mark kind={mark} on={!!on} />}
      {expanded !== undefined && <View style={expanded ? { transform: [{ rotate: "180deg" }] } : null}><LeafIcon name="chev" size={18} color={c.muted} /></View>}
      {onPress && !mark && expanded === undefined && (chevron ?? (ground && !icon && !image)) && <LeafIcon name="leftArrow" size={18} color={c.field} />}
    </>
  );
  const box: ViewStyle = { ...rtlRow, gap: 13, width: "100%", minHeight: icon || image ? 64 : 62, paddingVertical: 8, paddingHorizontal: ground ? 14 : 0 };
  const line = <>{under ? <View style={{ flex: 1, minWidth: 0 }}><View style={[rtlRow, { gap: 13 }]}>{body}</View>{<View style={{ paddingRight: icon || image ? 61 : 0 }}>{small}</View>}</View> : body}</>;
  if (!onPress) return <View testID={testID} accessible={!children && typeof end !== "object"} style={[box, style]}>{line}</View>;
  return (
    <Lit testID={testID} onPress={onPress} disabled={disabled} past={ground ? -5 : 10} accessibilityLabel={label ?? [title, dot, note, typeof end === "string" ? end : ""].filter(Boolean).join("، ")} accessibilityHint={hint}
      accessibilityRole={mark === "check" ? "checkbox" : mark === "radio" ? "radio" : mark === "switch" ? "switch" : "button"}
      aria-checked={mark ? !!on : undefined} aria-expanded={expanded} accessibilityState={{ disabled: !!disabled, ...(mark ? { checked: !!on } : null), ...(expanded === undefined ? null : { expanded }) }} style={[box, disabled && { opacity: 0.5 }, style]}>
      {line}
    </Lit>
  );
}
const ending = (end: React.ReactNode) => (typeof end === "string" || typeof end === "number" ? <L weight={600} end>{end}</L> : end ?? null);

export type Fact = {
  label: string; value: React.ReactNode;
  /** The sum: the only line of the page that is drawn stands above it. */
  total?: boolean;
  /** A part of the line above it. */
  part?: boolean;
  /** An answer in words: it does not widen the column of figures. */
  words?: boolean;
  color?: string;
  testID?: string;
};
/** What something is made of: names at the right, figures at the left, units under units. The column is a least width: a phone that draws the
 *  figures a hair wider than they were measured widens it, and never breaks «ل.س» in two. */
export function Facts({ items, style, testID, size = 15 }: { items: (Fact | false | null | undefined)[]; style?: StyleProp<ViewStyle>; testID?: string; size?: number }) {
  const c = useLeaf(), letters = useLetters(), big = isBig(letters), shown = items.filter(Boolean) as Fact[];
  const figure = (f: Fact) => (typeof f.value === "string" && !f.words && /\d/.test(f.value) ? f.value : "");
  const column = Math.max(0, ...shown.map((f) => (figure(f) ? widthOf(figure(f)) * (f.total ? 17 : f.part ? 14 : size) * letters + 3 : 0)));
  return (
    <View testID={testID} style={style}>
      {shown.map((f, i) => (
        <View key={f.label + i} testID={f.testID} accessible accessibilityLabel={typeof f.value === "string" ? `${f.label}: ${f.value}` : undefined}
          style={[rtlRow, { alignItems: "baseline", justifyContent: "space-between", gap: 16, paddingVertical: 7 }, /** Large letters: an amount that finds no room beside its name goes under it. */ big && { flexWrap: "wrap", rowGap: 0 }, f.part && { paddingTop: 0, paddingRight: 14 },
            f.total && i > 0 && { marginTop: 7, paddingTop: 13, borderTopWidth: 1.5, borderTopColor: c.rule }]}>
          <L size={f.total ? 17 : f.part ? 14 : size} weight={f.total ? 700 : 400} color={f.total ? c.text : c.muted} style={big ? { flexGrow: 1, flexShrink: 1 } : evenShare()}>{f.label}</L>
          {typeof f.value === "string"
            ? <L size={f.total ? 17 : f.part ? 14 : size} weight={f.total ? 700 : 600} color={f.color ?? (f.part ? c.muted : undefined)} style={big ? { marginRight: "auto", ...(figure(f) ? { flexShrink: 0 } : null) } : figure(f) ? { minWidth: column, flexShrink: 0 } : { maxWidth: "62%" }}>{f.value}</L>
            : f.value}
        </View>
      ))}
    </View>
  );
}

/** One thing on one leaf: what is in it, what it adds up to, and on its darker foot the figure that counts. */
export function Bill({ children, facts, foot, style, testID }: { children?: React.ReactNode; facts?: (Fact | false | null | undefined)[]; foot?: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const c = useLeaf();
  return (
    <OnGround.Provider value>
      <View testID={testID} style={[{ backgroundColor: c.wash, overflow: "hidden", paddingTop: 5 }, leaf("body"), style]}>
        {children}
        {!!facts?.some(Boolean) && <Facts items={facts} style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 }} />}
        {!!foot && <View style={{ backgroundColor: c.tint, paddingHorizontal: 18, paddingTop: 13, paddingBottom: 14 }}>{foot}</View>}
      </View>
    </OnGround.Provider>
  );
}
/** The foot of a bill: one word and the figure that counts. */
export function BillTotal({ label, value, color, size = 24 }: { label: string; value: string; color?: string; size?: number }) {
  const letters = useLetters(), { width } = useRoom();
  const most = Math.min(size, Math.floor((Math.min(width, 560) * 0.56) / (widthOf(value) * letters)));
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={[rtlRow, { justifyContent: "space-between", columnGap: 16, flexWrap: "wrap", alignItems: "baseline" }]}>
      <L size={17} weight={700} style={{ flexGrow: 1 }}>{label}</L>
      <L size={Math.max(15, most)} weight={800} color={color} numberOfLines={1} style={{ flexShrink: 0 }}>{value}</L>
    </View>
  );
}

export type Key = { icon: string; label: string; onPress: () => void; tone?: "warn"; testID?: string; name?: string; disabled?: boolean };
/** What he does every day, as keys beside each other: up to four in a row, two by two where the letters are large. */
export function Keys({ items, label = "أفعال سريعة", style, testID }: { items: (Key | false | null | undefined)[]; label?: string; style?: StyleProp<ViewStyle>; testID?: string }) {
  const c = useLeaf(), big = isBig(useLetters()), { width } = useRoom();
  const shown = items.filter(Boolean) as Key[], n = shown.length;
  if (!n) return null;
  const two = big && (n === 4 || n === 2), per = two ? 2 : Math.min(4, n), gap = per === 4 ? (width <= 345 ? 6 : 8) : 10;
  const lines: Key[][] = [];
  for (let i = 0; i < n; i += per) lines.push(shown.slice(i, i + per));
  return (
    <View testID={testID} accessibilityLabel={label} style={[{ gap }, style]}>
      {lines.map((line, i) => (
        <View key={i} style={{ flexDirection: "row-reverse", alignItems: "stretch", gap }}>
          {line.map((key) => (
            <Squeeze key={key.label} testID={key.testID} onPress={key.onPress} disabled={key.disabled} accessibilityRole="button" accessibilityLabel={key.name ?? key.label} accessibilityState={{ disabled: !!key.disabled }}
              style={{ flex: 1, minWidth: 0, opacity: key.disabled ? 0.5 : 1 }}
              face={[{ flexGrow: 1, alignItems: "center", backgroundColor: key.tone === "warn" ? c.warnFill : c.tint }, leaf("body"),
                two ? { flexDirection: "row-reverse", gap: 10, minHeight: 64, paddingVertical: 8, paddingHorizontal: 14 } : { gap: 8, minHeight: 90, paddingTop: 18, paddingBottom: 12, paddingHorizontal: per === 4 && width <= 345 ? 2 : 6 }]}>
              <LeafIcon name={key.icon} size={26} color={key.tone === "warn" ? c.warn : c.primary} />
              <L size={per === 4 && width <= 345 ? 13 : 14} weight={600} center={!two} style={{ lineHeight: undefined, alignSelf: two ? "center" : "stretch" }}>{key.label}</L>
            </Squeeze>
          ))}
          {line.length < per && Array.from({ length: per - line.length }, (_, x) => <View key={"r" + x} style={{ flex: 1 }} />)}
        </View>
      ))}
    </View>
  );
}

/** A word beside the work: it needs him, it stopped, it is good, or it only tells. */
export function Note({ icon, tone, title, children, action, style, testID, alert }: {
  icon: string; tone?: LeafTone; title?: string; children?: React.ReactNode; action?: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string; alert?: boolean;
}) {
  const c = useLeaf(), t = toneOf(c, tone);
  return (
    <View testID={testID} accessibilityRole={alert ? "alert" : undefined} style={[{ flexDirection: "row-reverse", alignItems: "flex-start", gap: 11, borderRadius: NOTE, paddingVertical: 13, paddingHorizontal: 16, backgroundColor: !tone || tone === "plain" ? c.wash : t.fill }, style]}>
      <View style={{ marginTop: 2 }}><LeafIcon name={icon} size={21} color={t.ink} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {!!title && <L weight={700}>{title}</L>}
        {typeof children === "string" ? <L>{children}</L> : children}
        {!!action && <OnGround.Provider value><View style={{ marginTop: 9 }}>{action}</View></OnGround.Provider>}
      </View>
    </View>
  );
}

/** A state in one word with its icon: no ground of its own. */
export function StateWord({ icon, label, tone = "plain", testID }: { icon?: string; label: string; tone?: LeafTone; testID?: string }) {
  const c = useLeaf(), ink = tone === "plain" ? c.muted : toneOf(c, tone).ink;
  return <View testID={testID} style={[rtlRow, { gap: 5 }]}>{!!icon && <LeafIcon name={icon} size={16} color={ink} />}<L size={13} weight={600} color={ink}>{label}</L></View>;
}

/** A choice that stands alone or in a line of its own kind. */
export function Chip({ label, on, onPress, icon, count, disabled, role = "button", name, tight, testID, style }: {
  label: string; on?: boolean; onPress: () => void; icon?: string; count?: number; disabled?: boolean; role?: "button" | "radio" | "checkbox" | "tab"; name?: string; /** Several short figures that belong in one line. */ tight?: boolean; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const c = useLeaf(), ground = useOnGround(), ink = on ? "#FFFFFF" : c.text;
  return (
    <Squeeze testID={testID} onPress={onPress} disabled={disabled} accessibilityRole={role} accessibilityLabel={name ?? (count != null ? `${label}، ${count}` : label)} style={[{ opacity: disabled ? 0.45 : 1 }, style]}
      aria-checked={role === "radio" || role === "checkbox" ? !!on : undefined} accessibilityState={{ disabled: !!disabled, ...(role === "button" || role === "tab" ? { selected: !!on } : { checked: !!on }) }}
      face={[rtlRow, { minHeight: 48, justifyContent: "center", gap: 8, paddingHorizontal: tight ? 10 : 16, paddingVertical: 4, backgroundColor: on ? c.action : ground ? c.paper : c.wash }, leaf("chip")]}>
      {!!icon && <LeafIcon name={icon} size={20} color={on ? "#FFFFFF" : c.primary} />}
      <L weight={600} color={ink} numberOfLines={1}>{label}</L>
      {count != null && <L weight={700} color={on ? "#FFFFFF" : c.primary}>{count}</L>}
    </Squeeze>
  );
}

/** A round button that is only its icon. `box` stands on a tinted ground, `quiet` on none. */
export function RoundButton({ icon, label, onPress, box, quiet, on, tone, count, disabled, size = 48, testID, style }: {
  icon: string; label: string; onPress: () => void; box?: boolean; quiet?: boolean; on?: boolean; tone?: "warn" | "bad"; count?: number; disabled?: boolean; size?: number; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const c = useLeaf(), ground = useOnGround();
  const fill = on ? c.action : tone === "warn" ? c.warnFill : tone === "bad" ? c.redFill : box ? (ground ? c.bg : c.tint) : quiet ? "transparent" : ground ? c.paper : c.wash;
  const ink = on ? "#FFFFFF" : tone === "warn" ? c.warn : tone === "bad" ? c.red : c.primary;
  return (
    <Squeeze testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, ...(on === undefined ? null : { selected: on }) }}
      hitSlop={size < 48 ? (48 - size) / 2 : undefined} style={[{ opacity: disabled ? 0.35 : 1 }, style]} face={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: fill }}>
      <LeafIcon name={icon} size={size < 44 ? 20 : 23} color={ink} />
      {!!count && <Count n={count} style={{ position: "absolute", top: -1, left: -2 }} ring={ground ? c.wash : c.bg} />}
    </Squeeze>
  );
}

/** A count on gold: something waits. */
export function Count({ n, style, ring }: { n: number; style?: StyleProp<ViewStyle>; ring?: string }) {
  const c = useLeaf();
  return (
    <View pointerEvents="none" style={[{ minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", boxShadow: ring ? `0px 0px 0px 2px ${ring}` : undefined }, style]}>
      <L size={12} weight={700} color={c.onAccent} allowFontScaling={false} style={{ lineHeight: 20 }}>{n > 99 ? "99+" : n}</L>
    </View>
  );
}

/** How far something has come: no numbers, they stand beside it. */
export function Progress({ value, color, style, label }: { value: number; color?: string; style?: StyleProp<ViewStyle>; label?: string }) {
  const c = useLeaf(), share = Math.max(0, Math.min(1, value));
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }} style={[{ height: 9, borderRadius: 5, backgroundColor: c.tint, overflow: "hidden", flexDirection: "row-reverse" }, style]}>
      <View style={{ width: `${share * 100}%`, borderRadius: 5, backgroundColor: color ?? c.action }} />
    </View>
  );
}

export type Segment<K extends string> = { key: K; label: string; /** Drawn over its name, in the name's colour. */ lead?: (color: string) => React.ReactNode; count?: number; testID?: string; name?: string; disabled?: boolean };

