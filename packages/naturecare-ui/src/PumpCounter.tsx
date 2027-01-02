// A fuel-pump counter: every digit is a wheel that rolls to its new figure in the direction the number moves, the
// units first and each higher place 30ms later, so a changing amount reads as a meter running up or down rather than
// text being replaced. A wheel that wraps (9→0 going up, 0→9 going down) rolls through instead of rewinding, a roll
// caught mid-flight carries on from where it is, and when the number of digits changes the leading digit collapses
// or grows in place. `drum` sets each digit in a faint recessed slot with a soft shade at its top and foot, like a
// fuel pump's drum (the comma stays a narrow bare cell between them). Reduced motion (or `still`): the figures change at once. The rules live in drum.ts.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { withAlpha } from "./color";
import { briskSlotTiming, carryLeaving, drumRoll, drumSlots, drumStrip, flightPosition, pumpFigure, rollDirection, rollTiming, wholeTurn, type DrumFlight, type DrumSlot, type RollDirection, type RollPace } from "./drum";
import { duration, ease, native } from "./motion";
import { landRun } from "./readableFade";
import { useReduceMotion, useUITheme } from "./theme";

const FIGURES = drumStrip();
const outCurve = (t: number) => ease.out(t);

type Widths = { digit: number; separator: number };
type Look = { height: number; fontSize: number; color: string; drum: boolean; shade?: string; figure: TextStyle; padX: number; gap: number; pace: RollPace;
  glyph: (char: string) => string;
  /** Arabic-Indic digits have no tabular widths: each wheel then takes the width of the digit it shows, so «١٠٤» reads
   *  as one figure and not as three spaced glyphs (QA of the order-placed screen, 18 December 2026). */
  proportional: boolean };

const ARABIC = "٠١٢٣٤٥٦٧٨٩";
/** Latin figures as the apps write them, or the customer app's Arabic-Indic ones (with its grouping and decimal marks). */
const glyphs = (numerals: "latin" | "arabic") => numerals === "arabic"
  ? (char: string) => (char >= "0" && char <= "9" ? ARABIC[Number(char)] : char === "," ? "٬" : char === "." ? "٫" : char)
  : (char: string) => char;

/** A figure as the counter shows it (grouped, in the chosen digits) with its currency: what a screen reader should hear. */
export const pumpSpoken = (value: number, numerals: "latin" | "arabic" = "latin", currency: string | false = "ل.س") =>
  Array.from(pumpFigure(value), glyphs(numerals)).join("") + (currency ? ` ${currency}` : "");

export type PumpCounterProps = {
  value: number;
  /** The figures' ink. */
  color: string;
  /** Glyph size before the app's text scale (capped at 1.3×, so the counter never breaks its line). */
  size?: number;
  hidden?: boolean;
  /** Drawn on the left of the figures, smaller; false for none (a points balance). */
  currency?: string | false;
  /** What a screen reader hears instead of the figure and currency. */
  accessibilityLabel?: string;
  /** false when the counter sits inside a larger element that speaks for it (the pump meter). */
  accessible?: boolean;
  /** Recessed drum slots with a soft top and foot shade. */
  drum?: boolean;
  /** The colour of the surface the drum sits on, for its shade (defaults to no shade). */
  shade?: string;
  /** Change at once, without rolling (a locked amount). */
  still?: boolean;
  /** `brisk` where the figure answers her typing (every wheel lands within 220–320 ms); `default` for balances;
   *  `meter` for a longer run in which the units always turn (a chosen plan's rates). */
  pace?: RollPace;
  /** The figures' script: Latin (the default) or the customer app's Arabic-Indic. */
  numerals?: "latin" | "arabic";
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

export function PumpCounter({ value, color, size = 40, hidden = false, currency = "ل.س", accessibilityLabel, accessible = true, drum = false, shade, still = false, pace = "default", numerals = "latin", testID, style }: PumpCounterProps) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const moving = !reduced && !still && !hidden;
  const fontSize = Math.round(size * Math.min(theme.textScale ?? 1, 1.3));
  const height = Math.round(fontSize * 1.25);
  const text = pumpFigure(value);
  const [shown, setShown] = useState(() => ({ text, value, direction: 0 as RollDirection | 0, turn: 0, slots: drumSlots("", text) }));
  if (shown.text !== text) {
    // A change landing while a wheel is still collapsing keeps that wheel until it has gone, so it never pops out.
    const slots = moving ? carryLeaving(shown.slots, drumSlots(shown.text, text)) : drumSlots("", text);
    setShown({ text, value, direction: rollDirection(shown.value, value), turn: shown.turn + (pace === "meter" && wholeTurn(shown.text, text) ? 1 : 0), slots });
  }
  const widths = useRef<Widths>({ digit: 0, separator: 0 });
  const gone = useCallback((key: string) => {
    setShown((current) => ({ ...current, slots: current.slots.filter((slot) => !(slot.key === key && slot.state === "leave")) }));
  }, []);
  const figure = useMemo<TextStyle>(() => ({
    fontSize, color, textAlign: "center", fontVariant: ["tabular-nums"],
    fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700",
  }), [fontSize, color, theme.font.bold]);
  const look: Look = { height, fontSize, color, drum, shade, figure, padX: drum ? Math.max(2, Math.round(fontSize * 0.12)) : 0, gap: drum ? 2 : 0, pace,
    glyph: glyphs(numerals), proportional: numerals === "arabic" };
  const spoken = Array.from(text, look.glyph).join("");
  const label = accessibilityLabel ?? (hidden ? "المبلغ مخفي" : currency ? `${spoken} ${currency}` : spoken);
  const face = <>
    {/* The currency on the left of the figures, as every amount in the apps reads in Arabic. */}
    {/* Never under 11pt: at a small figure (the savings meter's 18) 0.42 alone would draw an unreadable 8pt «ل.س». */}
    {!!currency && <Text allowFontScaling={false} style={[figure, styles.currency, { fontSize: Math.max(11, Math.round(fontSize * 0.42)), paddingBottom: Math.round(height * 0.16) }]}>{currency}</Text>}
    {hidden ? <Text allowFontScaling={false} style={[figure, { lineHeight: height }]}>••••</Text>
      : shown.slots.map((slot) => <Slot key={slot.key} slot={slot} direction={shown.direction} turn={shown.turn} moving={moving} look={look} widths={widths} onGone={gone} />)}
  </>;
  if (Platform.OS !== "web") {
    return <View testID={testID} accessible={accessible} accessibilityLabel={accessible ? label : undefined} style={[styles.row, LTR, style]}>{face}</View>;
  }
  // The browser: every wheel's 0-9 strip is real text in the page. The figure is named once (an image with its label,
  // which WebKit reads; a role-less label may be ignored), the wheels are hidden from assistive tech and from selection,
  // and a visually hidden copy of the figure keeps the amount selectable as «120,000 ل.س» (QA, 8 December 2026).
  return (
    <View testID={testID} role={accessible ? "img" : undefined} aria-label={accessible ? label : undefined} style={[styles.row, LTR, style]}>
      <View aria-hidden style={[styles.face, LTR]}>{face}</View>
      {accessible && !hidden && <Text style={styles.copy}>{label}</Text>}
    </View>
  );
}

/** One place of the figure: a wheel or a separator, which grows in or collapses away when the digit count changes. */
function Slot({ slot, direction, turn, moving, look, widths, onGone }: {
  slot: DrumSlot; direction: RollDirection | 0; turn: number; moving: boolean; look: Look; widths: React.RefObject<Widths>; onGone: (key: string) => void;
}) {
  const entering = slot.state === "enter" && moving;
  const presence = useRef(new Animated.Value(entering ? 0 : 1)).current;
  // While growing or collapsing the slot's width follows its presence; at rest it takes its natural width.
  const [sized, setSized] = useState(entering);
  const aim = useRef(entering ? 0 : 1);
  const run = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => {
    const want = slot.state === "leave" ? 0 : 1;
    if (!moving) {
      run.current?.stop();
      presence.setValue(want);
      aim.current = want;
      setSized(false);
      if (!want) onGone(slot.key);
      return;
    }
    if (aim.current === want) return;
    aim.current = want;
    setSized(true);
    run.current?.stop();
    // Growing in and collapsing away both ease out: a leaving digit starts at once and slows at the end (motion.ts).
    run.current = Animated.timing(presence, { toValue: want, duration: look.pace === "brisk" ? (want ? briskSlotTiming.enter : briskSlotTiming.leave) : want ? duration.enter : duration.exit, easing: ease.out, useNativeDriver: false });
    run.current.start(({ finished }) => {
      if (!finished) return;
      if (want) setSized(false); else onGone(slot.key);
    });
  }, [slot.state, slot.key, moving, presence, onGone, look.pace]);
  useEffect(() => () => run.current?.stop(), []);
  const isDigit = slot.digit != null;
  const measure = !sized && slot.state === "stay"
    ? (width: number) => { if (width > 0) widths.current[isDigit ? "digit" : "separator"] = width; }
    : undefined;
  const natural = isDigit ? widths.current.digit || Math.round(look.fontSize * 0.62) + look.padX * 2 : widths.current.separator || Math.round(look.fontSize * 0.32);
  const frame = sized
    ? { width: presence.interpolate({ inputRange: [0, 1], outputRange: [0, natural] }), opacity: presence, overflow: "hidden" as const }
    : null;
  return (
    <Animated.View style={[isDigit && look.gap ? { marginHorizontal: look.gap / 2 } : null, frame]}>
      {isDigit
        ? <Wheel digit={slot.digit as number} place={slot.place} direction={slot.state === "enter" ? 1 : direction} turn={slot.place === 0 ? turn : 0} entering={slot.state === "enter" && moving} moving={moving} look={look} onWidth={measure} />
        : <Text allowFontScaling={false} onLayout={measure ? (event) => measure(event.nativeEvent.layout.width) : undefined}
          style={[look.figure, { height: look.height, lineHeight: look.height }, look.drum && [styles.separator, { width: Math.round(look.fontSize * 0.3) }]]}>{look.glyph(slot.char)}</Text>}
    </Animated.View>
  );
}

function Wheel({ digit, place, direction, turn, entering, moving, look, onWidth }: {
  digit: number; place: number; direction: RollDirection | 0;
  /** Counts the changes in which this wheel keeps its figure and goes round once (the units at the `meter` pace). */
  turn: number; entering: boolean; moving: boolean; look: Look; onWidth?: (width: number) => void;
}) {
  const start = entering ? 0 : digit;
  const position = useRef(new Animated.Value(start)).current;
  const flight = useRef<DrumFlight | null>(null);
  const resting = useRef(start);
  const turned = useRef(turn);
  const shift = useMemo(() => Animated.multiply(position, -look.height), [position, look.height]);
  // Proportional digits: each glyph's own width, measured once from the font (the strip's ten Texts), and the wheel as
  // wide as the digit it lands on. The width snaps when a roll starts; the rolling strip stays centred in it.
  const glyphs = useRef<number[]>([]);
  const [measured, setMeasured] = useState<number[] | null>(null);
  const note = look.proportional ? (index: number, width: number) => {
    glyphs.current[index] = width;
    if (!measured && glyphs.current.filter((w) => w > 0).length === FIGURES.length) setMeasured([...glyphs.current]);
  } : undefined;
  useEffect(() => {
    const whole = turned.current !== turn;
    turned.current = turn;
    if (!moving) {
      position.stopAnimation();
      position.setValue(digit);
      flight.current = null;
      resting.current = digit;
      return;
    }
    const now = Date.now();
    const current = flight.current;
    const rolling = !!current && now - current.t0 < current.delay + current.duration;
    const at = (rolling ? flightPosition(current, now, outCurve) : null) ?? resting.current;
    const roll = drumRoll(at, digit, direction || 1, whole);
    if (!roll.steps) return;
    // A fresh change staggers the places; a roll caught mid-flight carries straight on (no pause).
    const timing = rollTiming(roll.steps, place, look.pace);
    const delay = rolling ? 0 : timing.delay;
    position.stopAnimation();
    position.setValue(roll.start);
    flight.current = { start: roll.start, end: roll.end, t0: now, delay, duration: timing.duration };
    resting.current = roll.end;
    // A wheel left short of its digit would show another amount: it lands on it even if the phone never reports the end.
    // A change that comes mid-roll reads where the wheel is, then stops this roll, then starts from there.
    landRun(Animated.timing(position, { toValue: roll.end, delay, duration: timing.duration, easing: ease.out, useNativeDriver: native }),
      () => { flight.current = null; position.setValue(roll.end); }, delay + timing.duration);
    // Only the digit (or its whole turn) starts a roll: the direction belongs to the change that brought it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digit, turn, moving]);
  return (
    <View onLayout={onWidth ? (event) => onWidth(event.nativeEvent.layout.width) : undefined}
      style={{ height: look.height, overflow: "hidden", paddingHorizontal: look.padX, borderRadius: look.drum ? Math.round(look.fontSize * 0.2) : 0,
        ...(measured ? { width: measured[digit] + look.padX * 2, alignItems: "center" as const } : null) }}>
      {look.drum && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: look.color, opacity: 0.09 }]} />}
      <Animated.View style={{ transform: [{ translateY: moving ? shift : -digit * look.height }] }}>
        {FIGURES.map((figure, index) => <Text key={index} allowFontScaling={false}
          onLayout={note ? (event) => note(index, event.nativeEvent.layout.width) : undefined}
          style={[look.figure, { height: look.height, lineHeight: look.height }, note && { alignSelf: "center" }]}>{look.glyph(figure)}</Text>)}
      </Animated.View>
      {look.drum && !!look.shade && <>
        <LinearGradient pointerEvents="none" colors={[withAlpha(look.shade, 0.85), withAlpha(look.shade, 0)]} style={[styles.shadeTop, { height: Math.round(look.height * 0.3) }]} />
        <LinearGradient pointerEvents="none" colors={[withAlpha(look.shade, 0), withAlpha(look.shade, 0.85)]} style={[styles.shadeFoot, { height: Math.round(look.height * 0.3) }]} />
      </>}
    </View>
  );
}

// Figures read left to right inside the right-to-left layouts. Not in the sheet below: a browser's style sheet does not know the word and says so.
const LTR = { direction: "ltr" } as const;
const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center" },
  currency: { marginRight: 6, opacity: 0.85 },
  // The web only: the drawn figure as one unselectable block, and its plain copy, there for selection and copying.
  face: { flexDirection: "row", alignItems: "flex-end", userSelect: "none" },
  copy: { position: "absolute", left: 0, bottom: 0, width: 1, height: 1, overflow: "hidden", opacity: 0 },
  separator: { opacity: 0.7 },
  shadeTop: { position: "absolute", left: 0, right: 0, top: 0 },
  shadeFoot: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
