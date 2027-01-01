// Cash counted by its notes, one line a note: the note as he holds it, what his notes of it come to, and how many there are.
// Made for a pile on the table at the end of the day: type a number and the keyboard's «التالي» goes to the next note, tap +
// for one more, or hold it and it counts on, faster after the first few. What a line comes to stands beside its note, or under
// it on every line when the widest sum has no room there, so a line never changes its height while he counts.
//
// Motion: the kit's +/- (a dip under the finger; the figure ticks 7px in the direction of the change, 120 ms). A note he has
// some of is filled at once. Reduced motion: no tick, and the dip is set at once.
import React, { memo, useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";
import { toDigits } from "./CountStepper";
import type { HapticHandler } from "./haptics";
import { T, rtlRow, touch, useType } from "./internal";
import { duration, ease, native, pressTo } from "./motion";
import { useReduceMotion } from "./theme";
import { selectWritten } from "./written";

/** The largest count of one note: four figures. */
const MOST = 9999;
const CHIP = 78, BOX = 54, STEP = touch + 4, GAP = 10;
const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
/** A held button steps after `wait`, then every `slow` ms, and every `fast` ms once it took `few` steps. */
export const noteCounterTiming = { wait: 380, slow: 130, fast: 55, few: 8 } as const;

export type NoteCounterProps = {
  /** The notes in the order they are counted, the largest first. */
  notes: readonly number[];
  /** How many of each; a note that is not there has none. */
  counts: Readonly<Record<string, number>>;
  onChange: (note: number, count: number) => void;
  /** What the notes of one line come to, as the app writes money (and hides it). */
  format: (sum: number) => string;
  disabled?: boolean;
  onHaptic?: HapticHandler;
  testID?: string;
};

export function NoteCounter({ notes, counts, onChange, format, disabled = false, onHaptic, testID }: NoteCounterProps) {
  const { px } = useType();
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width - 56);
  const boxes = useRef<Record<number, React.ComponentRef<typeof TextInput> | null>>({});
  // Room for «99,999,999» beside its note, or every sum goes under.
  const beside = width >= STEP * 2 + BOX + CHIP + GAP * 2 + px(88);
  return (
    <View testID={testID} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {notes.map((note, i) => {
        const count = counts[note] ?? 0, next = notes[i + 1];
        return <Line key={note} note={note} count={count} sum={count ? format(note * count) : ""} beside={beside} first={!i} disabled={disabled}
          box={(input) => { boxes.current[note] = input; }} onNext={next === undefined ? undefined : () => boxes.current[next]?.focus()}
          onChange={onChange} onHaptic={onHaptic} testID={testID ? `${testID}-${note}` : undefined} />;
      })}
    </View>
  );
}

type LineProps = Pick<NoteCounterProps, "onChange" | "onHaptic" | "disabled" | "testID"> & {
  note: number; count: number; sum: string; beside: boolean; first: boolean;
  box: (input: React.ComponentRef<typeof TextInput> | null) => void; onNext?: () => void;
};
// Counting on one line draws that line alone: the handlers do the same thing on every render, so they are not compared.
const same = (a: LineProps, b: LineProps) => a.count === b.count && a.sum === b.sum && a.beside === b.beside && a.disabled === b.disabled && a.note === b.note
  && a.onChange === b.onChange;
const Line = memo(function Line({ note, count, sum, beside, first, disabled, box, onNext, onChange, onHaptic, testID }: LineProps) {
  const { theme, px } = useType();
  const reduced = useReduceMotion();
  const [focused, setFocused] = useState(false);
  const tick = useRef(new Animated.Value(0)).current;
  const now = useRef(count), shown = useRef(count);
  useEffect(() => {
    const before = shown.current;
    shown.current = now.current = count;
    if (reduced || focused || before === count) return;
    // More: the new figure arrives from below; less: from above.
    tick.setValue(count > before ? 7 : -7);
    const run = Animated.timing(tick, { toValue: 0, duration: duration.press, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => { run.stop(); tick.setValue(0); };
  }, [count, reduced, focused, tick]);
  // `now` moves with the step itself: a held button is ahead of the next drawing.
  const step = (by: number, felt = true) => {
    const next = Math.min(Math.max(now.current + by, 0), MOST);
    if (next === now.current) return;
    now.current = next;
    if (felt) onHaptic?.("selection");
    onChange(note, next);
  };
  const name = grouped(note), on = count > 0;
  const chip = on ? theme.onBrand : theme.brand;
  return (
    <View testID={testID} style={[rtlRow, { gap: GAP, minHeight: beside ? 62 : 74, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderColor: theme.line }]}>
      <View accessible accessibilityLabel={on ? `أوراق ${name}، مجموعها ${sum}` : `أوراق ${name}، لا أوراق منها`}
        style={[{ flex: 1, minWidth: 0 }, beside ? [rtlRow, { gap: GAP }] : { alignItems: "flex-end", gap: 1 }]}>
        <View style={{ width: CHIP, height: 40, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: on ? theme.brandFill ?? theme.brand : theme.brandSoft }}>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { margin: 4, borderRadius: 7, borderWidth: 1.5, borderColor: chip, opacity: 0.24 }]} />
          <T size={16} bold center color={chip} numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ writingDirection: "ltr", fontVariant: ["tabular-nums"] }}>{name}</T>
        </View>
        <T testID={testID ? testID + "-sum" : undefined} size={on ? 15 : 13} bold={on} color={on ? theme.ink : theme.inkSoft} numberOfLines={1}
          style={{ lineHeight: px(22), fontVariant: ["tabular-nums"] }}>{on ? sum : "لا أوراق"}</T>
      </View>
      <View style={[rtlRow, { borderRadius: theme.radius.md, backgroundColor: theme.surfaceAlt }]}>
        <Step kind="more" note={name} enabled={!disabled && count < MOST} onStep={step} testID={testID ? testID + "-more" : undefined} />
        <Animated.View style={{ width: BOX, opacity: tick.interpolate({ inputRange: [-7, 0, 7], outputRange: [0.5, 1, 0.5] }), transform: [{ translateY: tick }] }}>
          <TextInput ref={box} testID={testID ? testID + "-count" : undefined} value={count ? String(count) : ""} editable={!disabled} placeholder="0"
            placeholderTextColor={theme.inkSoft} onChangeText={(text) => { const n = Number(toDigits(text, 4)); now.current = n; onChange(note, n); }}
            {...selectWritten(() => setFocused(true))} onBlur={() => setFocused(false)} keyboardType="number-pad" inputMode="numeric" maxLength={4}
            returnKeyType={onNext ? "next" : "done"} submitBehavior={onNext ? "submit" : "blurAndSubmit"} onSubmitEditing={onNext}
            accessibilityLabel={"عدد أوراق فئة " + name} maxFontSizeMultiplier={1.1}
            style={{ height: STEP, padding: 0, textAlign: "center", color: theme.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700",
              fontSize: px(19), fontVariant: ["tabular-nums"], writingDirection: "ltr" }} />
        </Animated.View>
        <Step kind="less" note={name} enabled={!disabled && on} onStep={step} testID={testID ? testID + "-less" : undefined} />
        {focused && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.md, borderWidth: 2, borderColor: theme.brand }]} />}
      </View>
    </View>
  );
}, same);

function Step({ kind, note, enabled, onStep, testID }: { kind: "less" | "more"; note: string; enabled: boolean; onStep: (by: number, felt?: boolean) => void; testID?: string }) {
  const { theme } = useType();
  const reduced = useReduceMotion();
  const press = useRef(new Animated.Value(1)).current;
  const held = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const more = kind === "more", by = more ? 1 : -1;
  const release = () => { clearTimeout(held.current); held.current = undefined; };
  useEffect(() => () => clearTimeout(held.current), []);
  // At its end the button rests, held or not.
  useEffect(() => { if (!enabled) release(); }, [enabled]);
  const hold = () => {
    const go = (n: number) => {
      const quick = n >= noteCounterTiming.few;
      onStep(by, !quick || n % 5 === 0);
      held.current = setTimeout(() => go(n + 1), quick ? noteCounterTiming.fast : noteCounterTiming.slow);
    };
    release();
    go(0);
  };
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={more ? `زد ورقة ${note}` : `أنقص ورقة ${note}`} accessibilityState={{ disabled: !enabled }} disabled={!enabled}
      onPress={() => onStep(by)} onLongPress={hold} delayLongPress={noteCounterTiming.wait}
      onPressIn={() => pressTo(press, 0.86, duration.press, reduced)}
      onPressOut={() => { release(); pressTo(press, 1, duration.feedback, reduced); }}>
      <Animated.View style={{ width: STEP, height: STEP, alignItems: "center", justifyContent: "center", opacity: enabled ? 1 : 0.32, transform: [{ scale: press }] }}>
        <Svg width={20} height={20} viewBox="0 0 24 24">
          <Path d={more ? "M12 5 V19 M5 12 H19" : "M5 12 H19"} stroke={theme.brand} strokeWidth={2.4} strokeLinecap="round" fill="none" />
        </Svg>
      </Animated.View>
    </Pressable>
  );
}
