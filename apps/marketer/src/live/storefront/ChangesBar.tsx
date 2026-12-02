import React, { useEffect, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Undo2 } from "lucide-react-native";
import Animated, { FadeInDown, FadeInUp, FadeOutDown, LinearTransition, ReduceMotion, useAnimatedStyle, useReducedMotion,
  useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { useToast } from "@naturecare/ui";
import { Banner, Button, Txt } from "../../design/kit";
import { font, radius, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { changesCount, type Change } from "./changes";
import { rtlRow, Sheet } from "./controls";

// «3 تغييرات · تجاهل · مراجعة» (development plan §4, «المظهر 2»): a sticky bar at the foot of a settings sheet while
// choices differ from what is applied. Nothing is applied until she reviews and confirms; the screen may preview live.
// The bar rises in once, and only its count pops when another option changes.
export function ChangesBar({ count, discard, review, disabled = false }: { count: number; discard: () => void; review: () => void; disabled?: boolean }) {
  const styles = useStyles();
  const color = usePalette();
  const reduced = useReducedMotion();
  const pop = useSharedValue(1);
  const last = useRef(count);
  useEffect(() => {
    if (last.current === count) return;
    last.current = count;
    if (!reduced) pop.set(withSequence(withTiming(1.18, { duration: 90 }), withTiming(1, { duration: 160 })));
  }, [count, pop, reduced]);
  const counter = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return (
    <Animated.View entering={FadeInDown.duration(240).reduceMotion(ReduceMotion.System)} exiting={FadeOutDown.duration(160).reduceMotion(ReduceMotion.System)}
      style={styles.bar} testID="changes-bar">
      <Animated.View style={[styles.count, counter]} accessible accessibilityRole="text" accessibilityLiveRegion="polite"
        accessibilityLabel={`${changesCount(count)} لم تُعتمد بعد`}>
        <Txt kind="small" tone="onHero" style={styles.bold} maxFontSizeMultiplier={1.3}>{changesCount(count)}</Txt>
      </Animated.View>
      <View style={styles.flex} />
      <Pressable accessibilityRole="button" accessibilityLabel="تجاهل التغييرات" disabled={disabled} onPress={discard}
        style={({ pressed }) => [styles.link, pressed && styles.pressed, disabled && styles.disabled]}>
        <Txt kind="small" tone="onHero" style={styles.bold}>تجاهل</Txt>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="مراجعة التغييرات" disabled={disabled} onPress={review}
        style={({ pressed }) => [styles.review, pressed && styles.pressed, disabled && styles.disabled]}>
        <Txt kind="small" style={[styles.bold, { color: color.heroTo }]}>مراجعة</Txt>
      </Pressable>
    </Animated.View>
  );
}

/** The review sheet: every pending change as before → after, each with its own undo, then apply or discard all. */
export function ChangesReview({ changes, visual, undo, apply, discard, close, applyTitle, busy, error, note }: {
  changes: Change[];
  visual?: (change: Change, side: "before" | "after") => React.ReactNode;
  undo: (key: string) => void;
  apply: () => Promise<boolean>;
  discard: () => void;
  close: () => void;
  applyTitle: string;
  busy: boolean;
  error?: string;
  note?: string;
}) {
  const styles = useStyles();
  const color = usePalette();
  const toast = useToast();
  return (
    <Sheet title="مراجعة التغييرات" busy={busy} onClose={close} footer={<>
      {!!error && <Banner tone="danger" message={error} />}
      <Button title={applyTitle} loading={busy} disabled={!changes.length} onPress={() => void apply().then((ok) => {
        if (ok) toast.show({ title: "اعتُمدت التغييرات", message: changesCount(changes.length), meaning: "done", durationMs: 2600 });
      })} />
      <Button title="تجاهل التغييرات" variant="ghost" disabled={busy} onPress={discard} />
    </>}>
      <Txt kind="small" tone="soft">{note ?? "لم يُعتمد شيء بعد. راجعي كل تغيير قبل الاعتماد، أو تراجعي عن أي واحد منها."}</Txt>
      {changes.map((change, index) => (
        <Animated.View key={change.key} entering={FadeInUp.delay(index * 45).duration(220).reduceMotion(ReduceMotion.System)}
          exiting={FadeOutDown.duration(150).reduceMotion(ReduceMotion.System)} layout={LinearTransition.duration(200).reduceMotion(ReduceMotion.System)}
          style={styles.row} accessible accessibilityLabel={`${change.label}: من ${change.before} إلى ${change.after}`}>
          <View style={styles.flex}>
            <Txt kind="small" tone="soft">{change.label}</Txt>
            <View style={styles.values}>
              <View style={styles.side}>{visual?.(change, "before")}<Txt style={styles.before} numberOfLines={2}>{change.before}</Txt></View>
              <Txt tone="brand" aria-hidden>←</Txt>
              <View style={styles.side}>{visual?.(change, "after")}<Txt style={styles.bold} numberOfLines={2}>{change.after}</Txt></View>
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`التراجع عن تغيير ${change.label}`} disabled={busy} onPress={() => undo(change.key)}
            style={({ pressed }) => [styles.undo, { backgroundColor: pressed ? color.brandSoft : color.surfaceAlt }]}>
            <View style={styles.mirror}><Undo2 size={18} color={color.brand} /></View>
          </Pressable>
        </Animated.View>
      ))}
    </Sheet>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  bar: { ...rtlRow, gap: space.xs, backgroundColor: color.heroTo, borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: 4, minHeight: touch + 8 },
  count: { minHeight: touch - 8, justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: "rgba(255,255,255,0.14)" },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  link: { minHeight: touch, justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.pill },
  review: { minHeight: touch, justifyContent: "center", paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: color.onHero },
  pressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
  disabled: { opacity: 0.5 },
  row: { ...rtlRow, gap: space.sm, borderWidth: 1, borderColor: color.line, borderRadius: corners.md, padding: space.md },
  values: { ...rtlRow, gap: space.sm, flexWrap: "wrap", marginTop: 2 },
  side: { ...rtlRow, gap: space.xs, flexShrink: 1 },
  before: { color: color.inkSoft, textDecorationLine: "line-through" },
  mirror: { transform: [{ scaleX: -1 }] },
  undo: { width: touch, height: touch, borderRadius: touch / 2, alignItems: "center", justifyContent: "center" },
}));
