import React, { useEffect, useRef } from "react";
import { Gift, Minus, Pencil, Plus, Trash2 } from "lucide-react-native";
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Txt } from "../../design/kit";
import { continuous, font } from "../../design/tokens";
import { useTextScale } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { useCollectionPalette } from "../collection/collectionPalette";
import type { Product } from "../model";
import { rtlRow } from "./controls";
import { offerQty } from "./offers";
import { useOfferTime } from "./useHomeRails";

const ease = Easing.bezier(0.18, 0.84, 0.23, 1);

// Only animate the committed count. A failed edit or a FlashList cell
// receiving a different product must not signal that a sale succeeded.
function useStepMotion(count: number, gifts: number) {
  const reduced = useReducedMotionSetting();
  const previous = useRef(count);
  const position = useSharedValue(0);
  const gift = useSharedValue(1);
  useEffect(() => {
    const delta = Math.sign(count - previous.current);
    previous.current = count;
    position.set(reduced ? 0 : delta);
    if (!reduced && delta) position.set(withTiming(0, { duration: 260, easing: ease, reduceMotion: ReduceMotion.Never }));
    gift.set(1);
    if (!reduced && delta > 0 && gifts) {
      gift.set(0);
      gift.set(withTiming(1, { duration: 390, easing: ease, reduceMotion: ReduceMotion.Never }));
    }
  }, [count, gifts, reduced, position, gift]);
  const bump = useAnimatedStyle(() => {
    const t = position.get(), d = Math.abs(t);
    return { opacity: interpolate(d, [0, 0.35, 1], [1, 1, 0.1]),
      transform: [{ translateY: 7 * t }, { scale: interpolate(d, [0, 0.35, 1], [1, 1.08, 0.78]) }] };
  });
  const celebrate = useAnimatedStyle(() => {
    const t = gift.get();
    return { opacity: Math.min(1, t / 0.66), transform: [
      { scale: interpolate(t, [0, 0.66, 1], [0.55, 1.13, 1]) },
      { rotate: `${interpolate(t, [0, 0.66, 1], [-12, 6, 0])}deg` },
    ] };
  });
  return { bump, celebrate };
}

export function CardStepper({ product, quantity, gifts, adjust, edit, narrow, short }: {
  product: Product; quantity: number; gifts: number; adjust: (p: Product, delta: number) => void; edit: () => void;
  narrow: boolean; short: boolean;
}) {
  const color = useCollectionPalette();
  const textScale = useTextScale();
  const wide = useWindowDimensions().width >= 535;
  const { bump, celebrate } = useStepMotion(quantity, gifts);
  const now = useOfferTime();
  const plusDisabled = quantity >= offerQty(product, now).max;
  const has = quantity > 0;
  // After adding the first piece or removing the last, keep keyboard focus
  // on the replacement control without pulling focus from a touch gesture.
  const plus = useRef<React.ComponentRef<typeof Pressable>>(null);
  const minus = useRef<React.ComponentRef<typeof Pressable>>(null);
  const keyboard = useRef(false);
  const change = (delta: 1 | -1) => {
    const node = (delta > 0 ? plus : minus).current as (React.ComponentRef<typeof Pressable> & { matches?: (selector: string) => boolean }) | null;
    keyboard.current = Platform.OS === "web" && (!has || (quantity === 1 && delta < 0))
      && !!node?.matches?.(":focus-visible");
    adjust(product, delta);
  };
  useEffect(() => {
    if (!keyboard.current) return;
    keyboard.current = false;
    const target = has && plusDisabled ? minus.current : plus.current;
    target?.focus();
  }, [has, plusDisabled, quantity]);
  const MinusIcon = quantity === 1 ? Trash2 : Minus;
  const editLabel = has ? "تعديل" : "الربح";
  const label = { color: color.brand, fontFamily: font.bold };
  const buttonSize = short ? styles.short : undefined;
  const bare = has && (narrow || textScale > 1 || quantity > 99);
  return (
    <Animated.View style={[styles.line, wide && styles.wide, narrow && styles.narrow, short && styles.shortLine, !has && bump]} testID={`quick-actions-${product.id}`}>
      <Pressable onPress={edit} accessibilityRole="button" accessibilityLabel={`${has ? "تعديل" : "تعديل ربح"} ${product.name}`}
        hitSlop={short ? 5 : 3} style={({ pressed }) => [styles.edit, buttonSize, pressed && styles.pressed]}>
        <Pencil size={15} color={color.brand} aria-hidden />
        {!bare && <Txt kind="small" style={label}>{editLabel}</Txt>}
      </Pressable>
      {gifts > 0 && <Animated.View style={[styles.gift, celebrate]} accessible accessibilityLabel={`${gifts} هدية`}>
        <Gift size={14} color={color.goldInk} aria-hidden />
        <Txt kind="caption" style={[styles.gifts, { color: color.goldInk }]}>{`+${gifts}`}</Txt>
      </Animated.View>}
      {has ? <View style={[styles.stepper, { backgroundColor: color.brandSoft }]} testID={`quick-stepper-${product.id}`}>
        <Pressable ref={plus} accessibilityRole="button" accessibilityLabel={`زيادة ${product.name}`}
          accessibilityState={{ disabled: plusDisabled }} disabled={plusDisabled} hitSlop={short ? 5 : 3}
          style={({ pressed }) => [styles.button, buttonSize, pressed && styles.pressed, plusDisabled && styles.disabled]} onPress={() => change(1)}>
          <Plus size={17} color={color.brand} aria-hidden />
        </Pressable>
        <Animated.View style={bump}>
          <Txt numeric accessibilityLiveRegion="polite" style={[styles.count, { color: color.brand }]}>{quantity}</Txt>
        </Animated.View>
        <Pressable ref={minus} accessibilityRole="button" accessibilityLabel={`${quantity === 1 ? "إزالة" : "إنقاص"} ${product.name}`} hitSlop={short ? 5 : 3}
          style={({ pressed }) => [styles.button, buttonSize, pressed && styles.pressed]} onPress={() => change(-1)}>
          <MinusIcon size={16} color={color.brand} aria-hidden />
        </Pressable>
      </View> : <Pressable ref={plus} accessibilityRole="button" accessibilityLabel={`إضافة قطعة واحدة من ${product.name}`}
        hitSlop={short ? 5 : 3} testID="shop-add" disabled={plusDisabled} accessibilityState={{ disabled: plusDisabled }}
        style={({ pressed }) => [styles.one, wide && styles.wideOne, buttonSize, { backgroundColor: color.brand }, pressed && styles.pressed, plusDisabled && styles.disabled]} onPress={() => change(1)}>
        <Plus size={16} color={color.onBrand} aria-hidden />
        <Txt kind="small" style={[label, { color: color.onBrand }]}>أضيفي</Txt>
      </Pressable>}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  line: { ...rtlRow, gap: 9, flexWrap: "wrap", alignContent: "center", justifyContent: "space-between", minHeight: 44 },
  wide: { justifyContent: "flex-start", gap: 14 },
  wideOne: { minWidth: 102 },
  shortLine: { minHeight: 39 },
  narrow: { gap: 4 },
  edit: { ...rtlRow, minHeight: 42, minWidth: 36, justifyContent: "center", gap: 6 },
  stepper: { ...rtlRow, borderRadius: 13, ...continuous },
  button: { minHeight: 42, width: 41, justifyContent: "center", alignItems: "center" },
  count: { minWidth: 24, textAlign: "center", fontFamily: font.bold },
  gift: { ...rtlRow, gap: 3 },
  gifts: { fontFamily: font.bold, writingDirection: "ltr" },
  one: { ...rtlRow, justifyContent: "center", minHeight: 42, minWidth: "48%", paddingHorizontal: 10, gap: 6, borderRadius: 13, ...continuous },
  short: { minHeight: 38 },
  pressed: { opacity: 0.72, transform: [{ scale: 0.97 }] },
  disabled: { opacity: 0.45 },
});
