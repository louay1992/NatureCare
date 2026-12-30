// Money as it stands on a page of the leaf design (the captain app, approved 29 December 2026): the one figure he owes, who hands cash to whom,
// what a step does to his custody, how a figure was reached, and the notes he counts. One rule everywhere: «أنت» stands on the right, the
// other side on the left, and the light side is where the cash is. Nothing here computes an amount: it draws what it is given.
import React, { useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { rtlRow } from "../internal";
import { useUITheme } from "../theme";
import { Amount } from "./Amount";
import { DewButton, LeafButton } from "./Button";
import { alpha, toneOf, useLeaf, type LeafTone } from "./colors";
import { POUNDS, sizeWithin, widthOf } from "./figures";
import { SkeletonBlock } from "../Skeleton";
import { useDew } from "./Ground";
import { useOnLeaf } from "./onLeaf";
import { Lit, Squeeze } from "./press";
import { noteCounterTiming } from "../NoteCounter";
import { Facts, Ground, RoundButton, useOnGround } from "./Rows";
import { PANEL, gutter, isBig, leaf } from "./shape";
import { L, LeafIcon, useLetters } from "./text";

/** How wide the page's own column is, inside its margins. */
export function usePageWidth() {
  const { width } = useWindowDimensions();
  return Math.min(width, 760) - 2 * gutter(width);
}

/** A word that is pressed inside or beside a sentence: gold on the leaf, the app's own colour on paper. */
export function WordLink({ label, onPress, icon, name, testID, disabled, tone, style }: { label: string; onPress: () => void; icon?: string; name?: string; testID?: string; disabled?: boolean; tone?: "bad"; style?: StyleProp<ViewStyle> }) {
  const c = useLeaf(), dew = useDew(), onLeaf = useOnLeaf(), ink = tone === "bad" ? c.red : onLeaf ? dew.gold : c.primary;
  return (
    <Pressable testID={testID} disabled={disabled} accessibilityRole="button" accessibilityLabel={name ?? label} accessibilityState={{ disabled: !!disabled }} onPress={onPress} hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
      style={({ pressed }) => [rtlRow, { minHeight: 44, gap: 6, opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }, style]}>
      {!!icon && <LeafIcon name={icon} size={18} color={ink} />}
      <L weight={700} color={ink}>{label}</L>
    </Pressable>
  );
}

/** What the leaf says about money: what the figure is, the figure itself, and one sentence on it. `word` stands in its place where there is none. */
export function MoneyLead({ label, end, value, word, hidden, currency = POUNDS, name, sentence, sentenceColor, children, top, testID, amountTestID, size = 56, sign }: {
  label?: string; /** Beside what it is: show it here only. */ end?: React.ReactNode; value?: number; word?: string; hidden?: boolean; currency?: string; name?: string;
  sentence?: React.ReactNode; sentenceColor?: string; children?: React.ReactNode; /** Over all of it: who hands and who receives. */ top?: React.ReactNode; testID?: string; amountTestID?: string; size?: number; sign?: "+" | "−";
}) {
  const dew = useDew(), c = useLeaf(), onLeaf = useOnLeaf(), room = usePageWidth(), letters = useLetters(), soft = onLeaf ? dew.soft : c.muted, ink = onLeaf ? "#FFFFFF" : c.text;
  const long = String(Math.abs(Math.round(value ?? 0))).length > 6;
  return (
    <View testID={testID} style={{ paddingTop: onLeaf ? 10 : 6 }}>
      {top}
      {!!label && <View style={[rtlRow, { gap: 8, flexWrap: "wrap" }]}><L size={17} color={soft} style={{ flexShrink: 1 }}>{label}</L>{end ? <View style={{ marginRight: "auto" }}>{end}</View> : null}</View>}
      {word !== undefined
        ? <L testID={amountTestID} size={Math.min(38 * Math.min(letters, 1.2), room * 0.112) / letters} weight={800} color={ink} style={{ paddingTop: 4 }}>{word}</L>
        : value !== undefined && <Amount testID={amountTestID} value={value} hidden={hidden} currency={hidden ? "" : currency} size={long ? Math.min(47, size) : size} room={room} color={ink} name={name ?? label} sign={sign} />}
      {typeof sentence === "string" ? <L color={sentenceColor ?? soft} style={{ marginTop: 2 }}>{sentence}</L> : sentence}
      {children}
    </View>
  );
}

const Arrow = ({ color, back, wide }: { color: string; back?: boolean; wide: number }) => (
  <Svg width={wide} height={24} viewBox="0 0 64 24" style={back ? { transform: [{ scaleX: -1 }] } : undefined}><Path d="M61 12H6M15 4 6 12l9 8" fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" /></Svg>
);
const shortName = (name: string) => { const w = String(name || "").trim().split(/\s+/); return w.length > 2 ? `${w[0]} ${w[w.length - 1]}` : w.join(" "); };

/** Who hands the cash and who receives it. The light side holds it now: he before the step, the other after it (`done`), or the other way round. */
export function Hands({ way, who, done, verb, testID, style }: {
  /** `out`: he hands it over. `in`: he receives it. */ way: "out" | "in"; who: string; done?: boolean; /** What the other does, where «تستلم» does not say it. */ verb?: string; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const c = useLeaf(), dew = useDew(), onLeaf = useOnLeaf(), { width } = useWindowDimensions(), big = isBig(useLetters()), narrow = width <= 345;
  const me = done ? (way === "out" ? "دفعت" : "استلمت") : way === "out" ? "تدفع" : "تستلم";
  const other = verb ?? (done ? (way === "out" ? "استلمت" : "دفعت") : way === "out" ? "تستلم" : "تدفع");
  const mine = (way === "out") !== !!done, arrow = narrow ? (big ? 26 : 38) : 60;
  const side = (name: string, does: string, has: boolean, last: boolean) => {
    const ink = has ? (onLeaf ? c.onIvory : "#FFFFFF") : onLeaf ? "#FFFFFF" : c.text, quiet = has ? ink : onLeaf ? dew.soft : c.muted;
    return (
      <View style={[{ flex: 1, minWidth: 0, minHeight: onLeaf ? 60 : 68, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: narrow && big ? 6 : 10, borderRadius: 26 },
        last ? { borderBottomRightRadius: 9 } : { borderBottomLeftRadius: 9 }, has ? { backgroundColor: onLeaf ? c.ivory : c.leaf, boxShadow: onLeaf ? "0px 10px 20px -12px rgba(0,0,0,0.6)" : undefined } : onLeaf ? dew.face : { backgroundColor: c.wash }]}>
        <L center weight={700} size={narrow && big ? 14 : 16} color={ink} style={{ lineHeight: undefined }}>{name}</L>
        <View style={[rtlRow, { gap: 5 }]}>{has && <LeafIcon name="cash" size={16} color={quiet} />}<L size={13} color={quiet} style={{ opacity: has ? 0.85 : 1, lineHeight: undefined }}>{does}</L></View>
      </View>
    );
  };
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={`أنت ${me}، ${who} ${other}`} style={[rtlRow, { gap: 8, alignItems: "stretch", maxWidth: 480, paddingBottom: onLeaf ? 14 : 0 }, style]}>
      {side("أنت", me, mine, false)}
      <View style={{ width: arrow, alignItems: "center", justifyContent: "center" }}><Arrow wide={arrow} back={way === "in"} color={onLeaf ? c.ivory : way === "out" ? c.info : c.primary} /></View>
      {side(shortName(who), other, !mine, true)}
    </View>
  );
}

/** What a step does to his custody: what it is now and what it becomes, or what it was and what it became. Not a figure is worked out here. */
export function Flow({ from, to, label = "عهدتك", done, say, format, testID }: {
  from: number; to: number; label?: string; done?: boolean; say?: string; /** Writes an amount: without its currency, and as dots while he hides them. */ format: (value: number) => string; testID?: string;
}) {
  const c = useLeaf(), onGround = useOnGround(), letters = useLetters(), room = (usePageWidth() - 36 - 40) / 2 - 2, size = sizeWithin(Math.max(widthOf(format(from)), widthOf(format(to))), room, 24, letters);
  const part = (name: string, value: number) => (
    <View style={{ flex: 1, minWidth: 0 }} accessible accessibilityLabel={`${name}: ${format(value)}`}>
      <L center size={14} color={c.muted}>{name}</L><L center size={size} weight={800}>{value === 0 ? "لا شيء" : format(value)}</L>
    </View>
  );
  return (
    <View testID={testID} style={[{ borderRadius: PANEL, paddingVertical: 14, paddingHorizontal: 18, backgroundColor: onGround ? "transparent" : c.wash }]}>
      <View style={[rtlRow, { gap: 10 }]}>{part(`${label} ${done ? "كانت" : "الآن"}`, from)}<LeafIcon name="leftArrow" size={20} color={c.field} />{part(done ? "صارت" : "تصير", to)}</View>
      {!!say && <L center size={13} color={c.muted} style={{ marginTop: 6 }}>{say}</L>}
    </View>
  );
}

export type MoneyStep = { key: string; label: string; /** With its sign, and dots while he hides it. */ text: string; /** Quietly beside its name: how many movements. */ note?: string; value: number; kind: "end" | "up" | "down"; onPress?: () => void };
/** How a figure was reached, one step under the other: each bar begins where the one above it ended. */
export function MoneySteps({ items, hidden, testID }: { items: MoneyStep[]; /** No bar tells what the dots hide. */ hidden?: boolean; testID?: string }) {
  const c = useLeaf();
  const marks = items.reduce<{ low: number; high: number; at: number }[]>((all, step) => {
    const before = all.length ? all[all.length - 1].at : 0, at = step.kind === "end" ? step.value : before + (step.kind === "up" ? step.value : -step.value);
    return [...all, step.kind === "end" ? { low: Math.min(0, at), high: Math.max(0, at), at } : { low: Math.min(before, at), high: Math.max(before, at), at }];
  }, []);
  const low = Math.min(0, ...marks.map((x) => x.low)), whole = Math.max(1, Math.max(0, ...marks.map((x) => x.high)) - low);
  return (
    <View testID={testID}>
      {items.map((step, i) => {
        const x = marks[i], line = (
          <>
            <View style={[rtlRow, { alignItems: "baseline", justifyContent: "space-between", gap: 12 }]}>
              <L weight={step.kind === "end" ? 700 : 400} style={{ flex: 1 }}>{step.label}{!!step.note && <L size={14} weight={400} color={c.muted}>{"  " + step.note}</L>}</L><L weight={700} end style={{ flexShrink: 0 }}>{step.text}</L>
            </View>
            {!hidden && <View style={{ height: 9, borderRadius: 5, marginTop: 4, backgroundColor: alpha(c.tint, 0.6), overflow: "hidden" }}>
              <View style={{ position: "absolute", top: 0, bottom: 0, right: `${((x.low - low) / whole) * 100}%`, width: `${Math.max(0.8, ((x.high - x.low) / whole) * 100)}%`, borderRadius: 5, borderBottomLeftRadius: 2, backgroundColor: step.kind === "end" ? c.text : step.kind === "up" ? c.action : c.info }} />
            </View>}
          </>
        );
        const box: ViewStyle = { minHeight: 52, paddingVertical: 8, justifyContent: "center" };
        return step.onPress ? <Lit key={step.key} past={10} accessibilityRole="button" accessibilityLabel={`${step.label}: ${step.text}`} onPress={step.onPress} style={box}>{line}</Lit> : <View key={step.key} accessible accessibilityLabel={`${step.label}: ${step.text}`} style={box}>{line}</View>;
      })}
    </View>
  );
}

export type Reach = { icon: string; label: string; onPress: () => void; name?: string; testID?: string; disabled?: boolean };
/** The ways to someone: round drops of dew on the leaf with their word under them, or three quiet buttons on paper. */
export function Reaches({ items, style }: { items: (Reach | false | null | undefined)[]; style?: StyleProp<ViewStyle> }) {
  const dew = useDew(), onLeaf = useOnLeaf(), { width } = useWindowDimensions(), big = isBig(useLetters()), shown = items.filter(Boolean) as Reach[], size = width <= 345 ? 50 : 54;
  if (!shown.length) return null;
  return (
    <View style={[rtlRow, { gap: onLeaf ? 10 : 8, alignItems: "flex-start", paddingTop: onLeaf ? 14 : 0 }, style]}>
      {shown.map((x) => onLeaf
        ? <View key={x.label} style={{ flex: 1, minWidth: 0, alignItems: "center", gap: 5 }}><DewButton icon={x.icon} label={x.name ?? x.label} onPress={x.onPress} size={size} testID={x.testID} disabled={x.disabled} /><L center size={14} color={dew.soft} accessible={false} style={{ lineHeight: undefined }}>{x.label}</L></View>
        : <LeafButton key={x.label} label={x.label} name={x.name} icon={big ? undefined : x.icon} kind="second" size="small" onPress={x.onPress} testID={x.testID} disabled={x.disabled} style={{ flex: 1 }} />)}
    </View>
  );
}

/** A surface with one figure of its own beside another: what is his and what is not. Two stand beside each other, one under the other in large letters. */
export function Pocket({ title, value, word, hidden, currency = POUNDS, note, mine, onPress, label, hint, testID, half, loading }: {
  title: string; value?: number; word?: string; hidden?: boolean; currency?: string; note?: string; /** His own money: in the app's colour. */ mine?: boolean; onPress?: () => void; label?: string; hint?: string; testID?: string; /** Another stands beside it. */ half?: boolean; /** The figure is on its way: its place, never a zero. */ loading?: boolean;
}) {
  const c = useLeaf(), { width } = useWindowDimensions(), big = isBig(useLetters()), room = usePageWidth(), pad = width <= 374 ? 14 : 16;
  const inside = (
    <>
      <L weight={600} style={{ lineHeight: undefined }}>{title}</L>
      {loading ? <SkeletonBlock width="62%" height={24} style={{ marginVertical: 6 }} /> : word !== undefined ? <L size={17} weight={800}>{word}</L> : <Amount value={value ?? 0} hidden={hidden} currency={hidden ? "" : currency} size={width <= 374 ? 20 : 25} room={(half && !big ? (room - 10) / 2 : room) - 2 * pad} color={mine ? c.primary : c.text} name={title} />}
      {!!note && <L size={13} color={c.muted} style={{ marginTop: "auto", lineHeight: undefined }}>{note}</L>}
    </>
  );
  const box: StyleProp<ViewStyle> = [{ flexGrow: 1, gap: 2, minHeight: big ? 0 : 112, paddingTop: 15, paddingBottom: 14, paddingHorizontal: pad, backgroundColor: c.wash, borderRadius: 26 }, mine ? { borderBottomLeftRadius: 9 } : { borderBottomRightRadius: 9 }];
  if (!onPress) return <View testID={testID} style={[box, { flex: 1 }]}>{inside}</View>;
  return <Squeeze testID={testID} accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityHint={hint} onPress={onPress} style={half && !big ? { flex: 1, minWidth: 0 } : { width: "100%" }} face={box}>{inside}</Squeeze>;
}
export function Pockets({ children }: { children: React.ReactNode }) {
  const big = isBig(useLetters());
  return <View style={big ? { gap: 10 } : { flexDirection: "row-reverse", alignItems: "stretch", gap: 10 }}>{children}</View>;
}

/** One movement of money in a list: what it was, why, when, and the figure at the far end, its units under the units of the others. */
export function MoneyRow({ title, lines, amount, color, onPress, label, testID, marks, children }: {
  title: string; lines?: (string | false | null | undefined)[]; /** With its sign; no currency: it is said once, above. */ amount: string; color?: string; onPress?: () => void; label?: string; testID?: string; /** A word that this one alone carries. */ marks?: React.ReactNode; children?: React.ReactNode;
}) {
  const c = useLeaf(), big = isBig(useLetters()), ground = useOnGround(), said = (lines ?? []).filter(Boolean) as string[];
  const small = <>{said.map((text) => <L key={text} size={13} color={c.muted}>{text}</L>)}{marks}{children}</>;
  const inside = (
    <>
      <View style={[rtlRow, { alignItems: "flex-start", gap: 12 }]}>
        <View style={{ flex: 1, minWidth: 0 }}><L weight={600}>{title}</L>{!big && small}</View>
        <L size={17} weight={700} end color={color} style={{ flexShrink: 0, writingDirection: "ltr", lineHeight: undefined, fontVariant: ["tabular-nums"] }}>{amount}</L>
      </View>
      {big && small}
    </>
  );
  const box: ViewStyle = { minHeight: 62, paddingVertical: 10, paddingHorizontal: ground ? 16 : 0, justifyContent: "center" };
  if (!onPress) return <View testID={testID} accessible accessibilityLabel={label} style={box}>{inside}</View>;
  return <Lit testID={testID} accessibilityRole="button" accessibilityLabel={label ?? [title, ...said, amount].join("، ")} onPress={onPress} past={ground ? -5 : 10} style={box}>{inside}</Lit>;
}

/** Answers to one question, each on a surface of its own: the chosen one is tinted and edged. */
export function OptionCard({ title, note, on, onPress, name, testID, disabled, end }: { title: string; note?: string; on: boolean; onPress: () => void; name?: string; testID?: string; disabled?: boolean; end?: React.ReactNode }) {
  const c = useLeaf();
  return (
    <Squeeze testID={testID} accessibilityRole="radio" accessibilityLabel={name ?? [title, note].filter(Boolean).join("، ")} aria-checked={on} accessibilityState={{ checked: on, disabled: !!disabled }} disabled={disabled} onPress={onPress} style={{ opacity: disabled ? 0.5 : 1 }}
      face={[rtlRow, { minHeight: 66, gap: 12, paddingVertical: 12, paddingHorizontal: 18, borderRadius: PANEL, borderBottomLeftRadius: 9, backgroundColor: on ? c.tint : c.wash, boxShadow: on ? `inset 0px 0px 0px 2.5px ${c.action}` : undefined }]}>
      <View style={{ flex: 1, minWidth: 0 }}><L weight={700}>{title}</L>{!!note && <L size={13} color={c.muted}>{note}</L>}</View>{end}
    </Squeeze>
  );
}

/** What he should find, what he counted, and what lies between: the third part says it in colour and in words. */
export function ThreeParts({ parts, testID }: { parts: { label: string; value: string; tone?: "bad" | "warn" | "good"; testID?: string }[]; testID?: string }) {
  const c = useLeaf(), letters = useLetters(), { width } = useWindowDimensions(), pad = width <= 345 ? 8 : 12, room = usePageWidth() - 18;
  // An amount stands whole: smaller where the three share a narrow line, and on two lines before it would be hard to read.
  const wide = Math.max(...parts.filter((x) => /\d/.test(x.value)).map((x) => widthOf(x.value)), 1), beside = sizeWithin(wide, room / 3.15 - 2 * pad, 17, letters), big = isBig(letters) || beside < 13;
  const size = big ? sizeWithin(wide, room / 2 - 2 * pad, 17, letters) : beside;
  return (
    <View testID={testID} style={{ flexDirection: "row-reverse", flexWrap: big ? "wrap" : "nowrap", gap: 4, padding: 5, backgroundColor: c.wash, borderRadius: PANEL }}>
      {parts.map((x, i) => {
        const last = i === parts.length - 1, t = x.tone ? toneOf(c, x.tone) : null;
        return (
          <View key={x.label} testID={x.testID} accessible accessibilityLabel={`${x.label}: ${x.value}`} style={[{ flexGrow: last ? 1.15 : 1, flexBasis: big ? (last ? "100%" : "45%") : 0, minWidth: 0, paddingVertical: 10, paddingHorizontal: pad, borderRadius: 20 }, last && { borderBottomLeftRadius: 7 }, t && { backgroundColor: t.fill }]}>
            <L size={13} color={t?.ink ?? c.muted}>{x.label}</L><L size={size} weight={700} color={t?.ink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{x.value}</L>
          </View>
        );
      })}
    </View>
  );
}

/** One kind of note: the note itself, what these are worth, and how many of it he has. A held button counts on, one by one and then quickly. */
export function NoteLine({ note, count, worth, onCount, most = 9999, disabled, testID, label, box, onNext, onHaptic }: {
  note: number; count: number; /** Written by the caller; empty before the first. */ worth?: string; onCount: (n: number) => void; most?: number; disabled?: boolean; testID?: string; label?: string;
  box?: (input: React.ElementRef<typeof TextInput> | null) => void; onNext?: () => void; onHaptic?: (kind: "selection") => void;
}) {
  const c = useLeaf(), { font } = useUITheme(), letters = useLetters(), page = usePageWidth(), on = count > 0, name = label ?? `فئة ${note}`, [focused, setFocused] = useState(false);
  // The notes are drawn smaller, all of them alike, where the sum beside one would not stand whole; and a sum longer than that takes a line of its own.
  const field = 48 * Math.min(letters, 1.3), rest = page - 98 - field, narrow = rest - 88 - 28 < widthOf("000,000") * 17 * letters, face = narrow ? 68 : 88, gap = narrow ? 6 : 14;
  const wide = widthOf(worth || "0"), room = rest - face - 2 * gap - 1, big = isBig(letters) || (on && room < wide * 11 * letters), sum = sizeWithin(wide, room, 17, letters);
  // It moves with the step itself: a held button is ahead of the next drawing.
  const now = useRef(count);
  useEffect(() => { now.current = count; }, [count]);
  const step = (by: number, felt = true) => { const next = Math.min(most, Math.max(0, now.current + by)); if (next === now.current) return; now.current = next; if (felt) onHaptic?.("selection"); onCount(next); };
  const value = (text: string) => { const n = Math.min(most, Number(text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "").slice(0, 4)) || 0); now.current = n; onCount(n); };
  return (
    <View testID={testID} style={[rtlRow, { minHeight: 64, paddingVertical: 6, gap, flexWrap: big ? "wrap" : "nowrap" }]}>
      <View accessible accessibilityLabel={name} style={{ width: face, height: narrow ? 44 : 48, borderRadius: 14, borderBottomLeftRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.action : c.tint }}>
        <View pointerEvents="none" style={{ position: "absolute", top: 5, bottom: 5, left: 5, right: 5, borderRadius: 9, borderBottomLeftRadius: 4, borderWidth: 1.5, borderColor: on ? "#FFFFFF" : c.primary, opacity: on ? 0.4 : 0.26 }} />
        <L weight={700} size={narrow ? 15 : 20} color={on ? "#FFFFFF" : c.primary} maxFontSizeMultiplier={1.1} numberOfLines={1} style={{ writingDirection: "ltr", lineHeight: undefined }}>{note.toLocaleString("en-US")}</L>
      </View>
      <View style={{ flex: 1, minWidth: big && on ? Math.ceil(wide * 15 * letters) : 40 }}><L testID={testID ? testID + "-sum" : undefined} size={on ? (big ? 15 : sum) : 15} weight={on ? 700 : 400} color={on ? c.text : c.muted} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{on ? worth ?? "" : "لا أوراق"}</L></View>
      <View style={[rtlRow, leaf("key"), { backgroundColor: c.tint, marginRight: big ? "auto" : 0, boxShadow: focused ? `inset 0px 0px 0px 2px ${c.action}` : undefined }]}>
        <NoteStep icon="minus" name={`أنقص ورقة ${name}`} enabled={!disabled && on} onStep={(felt) => step(-1, felt)} testID={testID ? testID + "-less" : undefined} />
        <TextInput ref={box} accessibilityLabel={`عدد أوراق ${name}`} testID={testID ? testID + "-count" : undefined} editable={!disabled} keyboardType="number-pad" inputMode="numeric" selectTextOnFocus value={count ? String(count) : ""} placeholder="0" placeholderTextColor={c.muted} onChangeText={value} maxLength={4}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} returnKeyType={onNext ? "next" : "done"} submitBehavior={onNext ? "submit" : "blurAndSubmit"} onSubmitEditing={onNext} maxFontSizeMultiplier={1.2} selectionColor={c.action}
          style={{ width: field, height: 50, padding: 0, textAlign: "center", color: c.text, fontFamily: font.bold, fontSize: 20 * Math.min(letters, 1.25), fontWeight: font.bold ? "normal" : "700", ...({ outlineStyle: "none" } as object) }} />
        <NoteStep icon="plus" name={`زد ورقة ${name}`} enabled={!disabled && count < most} onStep={(felt) => step(1, felt)} testID={testID ? testID + "-more" : undefined} />
      </View>
    </View>
  );
}
function NoteStep({ icon, name, enabled, onStep, testID }: { icon: string; name: string; enabled: boolean; onStep: (felt: boolean) => void; testID?: string }) {
  const held = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), latest = useRef(onStep);
  useEffect(() => { latest.current = onStep; });
  const release = () => { clearTimeout(held.current); held.current = undefined; };
  useEffect(() => () => clearTimeout(held.current), []);
  // At its end the button rests, held or not.
  useEffect(() => { if (!enabled) release(); }, [enabled]);
  const hold = () => {
    const go = (n: number) => { const quick = n >= noteCounterTiming.few; latest.current(!quick || n % 5 === 0); held.current = setTimeout(() => go(n + 1), quick ? noteCounterTiming.fast : noteCounterTiming.slow); };
    release(); go(0);
  };
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ disabled: !enabled }} disabled={!enabled} onPress={() => onStep(true)} onLongPress={hold} delayLongPress={noteCounterTiming.wait} onPressOut={release}
      style={({ pressed }) => ({ width: 49, height: 50, alignItems: "center", justifyContent: "center", opacity: enabled ? (pressed ? 0.55 : 1) : 0.35 })}><LeafIcon name={icon} size={21} /></Pressable>
  );
}

/** What is known by its number: the number as large as on the leaf of an order, its name beside it, and when it was. */
export function NumberLead({ no, title, lines, end, testID }: { no?: number | string; title: string; lines?: (string | false | null | undefined)[]; end?: React.ReactNode; testID?: string }) {
  const { width } = useWindowDimensions(), dew = useDew(), letters = useLetters(), big = isBig(letters), text = String(no ?? ""), size = Math.min(96, width * 0.255) * (text.length > 3 ? 0.62 : text.length > 2 ? 0.8 : 1);
  return (
    <View testID={testID} style={[rtlRow, { gap: width <= 345 ? 12 : 16, alignItems: "center", paddingBottom: 6, flexWrap: big && !!text ? "wrap" : "nowrap" }]}>
      {!!text && <L size={size / letters} weight={800} color="#FFFFFF" numberOfLines={1} style={{ lineHeight: size * 1.12, writingDirection: "ltr", letterSpacing: -1 }}>{text}</L>}
      <View style={{ flex: 1, minWidth: big ? 180 : 0 }}><L accessibilityRole="header" size={Math.min(25, width * 0.066)} weight={800} color="#FFFFFF">{title}</L>{(lines ?? []).filter(Boolean).map((x) => <L key={x as string} size={15} color={dew.soft}>{(x as string).replace(/ (?=\d{1,4}(?!\d))/g, "\u00a0")}</L>)}{end}</View>
    </View>
  );
}

/** A sum on one surface: its lines without the currency, and under the one line of the page what they come to. */
export function SumPanel({ items, testID, children }: { items: React.ComponentProps<typeof Facts>["items"]; testID?: string; children?: React.ReactNode }) {
  return <Ground testID={testID} style={{ paddingVertical: 9, paddingHorizontal: 18 }}><Facts items={items} />{children}</Ground>;
}

export type Happened = { title: string; note?: string; tone?: LeafTone; /** Still to come, or long past: a pale leaf. */ ahead?: boolean };
/** What happened, or what will, in its order: a leaf for each, the one that matters now in full colour, and a thread between them. */
export function Story({ items, testID }: { items: Happened[]; testID?: string }) {
  const c = useLeaf();
  return (
    <View testID={testID}>
      {items.map((x, i) => {
        const ink = toneOf(c, x.tone).ink, last = i === items.length - 1;
        return (
          <View key={x.title + i} style={{ flexDirection: "row-reverse", gap: 14 }}>
            <View style={{ width: 18, alignItems: "center" }}>
              <View style={[{ width: 16, height: 15, marginTop: 5, backgroundColor: x.ahead ? c.rule : ink }, leaf("dot")]} />
              {!last && <View style={{ flex: 1, width: 2, minHeight: 14, backgroundColor: c.rule, marginTop: 3 }} />}
            </View>
            <View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 0 : 16 }}><L weight={600}>{x.title}</L>{!!x.note && <L size={13} color={c.muted}>{x.note}</L>}</View>
          </View>
        );
      })}
    </View>
  );
}

export type TaskMark = { icon: string; text: string; /** It holds the task back. */ tone?: "warn" | "bad" };
/** A task that waits in a list and moves cash or goods: what he does with it on its leaf, for whom, how much and where. The whole line opens it, the phone beside it calls. */
export function CashTask({ icon, does, tone, name, amount, place, marks, onPress, label, onCall, callName, testID, callID }: {
  icon: string; /** One word: «ادفع». */ does: string; tone?: LeafTone; name: string; /** Without its currency. */ amount?: string; place?: string; marks?: (TaskMark | false | null | undefined)[];
  onPress: () => void; label?: string; onCall?: () => void; callName?: string; testID?: string; callID?: string;
}) {
  const c = useLeaf(), { width } = useWindowDimensions(), letters = useLetters(), big = isBig(letters), t = toneOf(c, tone), /* Large letters on a narrow phone: the amount goes under the name instead of breaking it. */ under = big || letters * 345 > width * 1.12, wide = width <= 374 ? 54 : 58, said = (marks ?? []).filter(Boolean) as TaskMark[];
  return (
    <View style={[rtlRow, { gap: width <= 345 ? 6 : 10 }]}>
      <Lit testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? [does, name, amount, place, ...said.map((x) => x.text)].filter(Boolean).join("، ")} style={{ flex: 1, minWidth: 0, flexDirection: "row-reverse", alignItems: "flex-start", gap: width <= 374 ? 11 : 14, paddingVertical: 11, minHeight: 78 }}>
        <View style={[{ width: big ? undefined : wide, minWidth: wide, minHeight: 56, paddingHorizontal: big ? 8 : 0, alignItems: "center", justifyContent: "center", gap: 1, backgroundColor: t.fill }, leaf("key")]}>
          <LeafIcon name={icon} size={22} color={t.ink} /><L center size={12} weight={700} color={t.ink} style={{ lineHeight: undefined }}>{does}</L>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={under ? undefined : [rtlRow, { alignItems: "flex-start", gap: 8 }]}>
            <L size={17} weight={700} style={under ? undefined : { flex: 1, minWidth: 0 }}>{name}</L>
            {!!amount && <L size={17} weight={700} end={!under} style={{ flexShrink: 0, writingDirection: "ltr", fontVariant: ["tabular-nums"] }}>{amount}</L>}
          </View>
          {!!place && <L size={14} color={c.muted}>{place}</L>}
          {said.map((x) => {
            const ink = x.tone ? toneOf(c, x.tone).ink : c.muted;
            return <View key={x.text} style={[rtlRow, { alignItems: "flex-start", gap: 7, marginTop: 3 }]}><View style={{ paddingTop: 3 }}><LeafIcon name={x.icon} size={17} color={ink} /></View><L size={14} weight={x.tone ? 600 : 400} color={ink} style={{ flex: 1, minWidth: 0 }}>{x.text}</L></View>;
          })}
        </View>
      </Lit>
      {!!onCall && <RoundButton testID={callID} icon="phone" box label={callName ?? "اتصل"} onPress={onCall} />}
    </View>
  );
}
