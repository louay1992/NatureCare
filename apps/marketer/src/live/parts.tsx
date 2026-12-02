import type { StorefrontOptions } from "./storefront/preferences";
import React, { useState } from "react";
import { NightDim } from "../design/NightDim";
import { Pressable, View } from "react-native";
import { Image } from "expo-image";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue } from "react-native-reanimated";
import { MeaningBadge } from "@naturecare/ui";
import { Txt } from "../design/kit";
import { radius, space, touch } from "../design/tokens";
import { usePalette } from "../design/Theme";
import { timing } from "../design/motion";
import { CartMark } from "../design/CartMark";
import { orderStatusLabel, type Product } from "./model";
import { orderMeaning, type Meaning } from "./storefront/meaning";

export const safeUrl = (u: unknown): u is string => typeof u === "string" && u.startsWith("https://");
export const coverOf = (p: Product) =>
  p.media.find((m) => m.kind === "image" && safeUrl(m.url))?.url ??
  p.media.find((m) => m.kind === "spin360" && safeUrl(m.frames?.[0]))?.frames?.[0];
export function thumbOf(product: Product) {
  const cover = product.media.find((media) => media.kind === "image" && safeUrl(media.url));
  return safeUrl(cover?.thumb) ? cover.thumb : coverOf(product);
}

// Every status badge is one of the kit's four meanings, with its word and its state icon (design standard §3.6).
export function StateBadge({ label, meaning, align = "end" }: { label: string; meaning: Meaning; align?: "start" | "end" | "auto" }) {
  return <MeaningBadge label={label} meaning={meaning} icon
    style={align === "auto" ? undefined : { alignSelf: align === "end" ? "flex-end" : "flex-start" }} />;
}
export function StatusBadge({ status, align = "auto" }: { status: string; align?: "start" | "end" | "auto" }) {
  return <StateBadge label={orderStatusLabel(status)} meaning={orderMeaning(status)} align={align} />;
}
// Statuses that need the marketer's attention (the captain could not finish, or nobody picked the order up yet).
export const needsFollowUp = (status: string) => ["new", "no_answer", "closed", "other"].includes(status);

export function Photo({ uri, label, height, fit = "contain" }: { uri?: string; label: string; height: number; fit?: "contain" | "cover" }) {
  const color = usePalette();
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState<string>();
  return (
    <View style={{ height, borderRadius: radius.md, backgroundColor: color.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
      {uri && failed !== uri ? (
        <Image source={{ uri }} accessibilityLabel={label} contentFit={fit} transition={reduced ? 0 : 160}
          recyclingKey={uri} onError={() => setFailed(uri)} style={{ width: "100%", height: "100%" }} />
      ) : (
        <Txt tone="faint" kind="small">{uri ? "الصورة غير متاحة" : "لا توجد صورة"}</Txt>
      )}
      <NightDim />
    </View>
  );
}

export function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  const color = usePalette();
  const btn = (title: string, to: number, off: boolean, name: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name + " " + label}
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={() => onChange(to)}
      style={({ pressed }) => ({ width: touch, height: touch, borderRadius: radius.md, backgroundColor: color.brandSoft,
        alignItems: "center", justifyContent: "center", opacity: off ? 0.4 : pressed ? 0.75 : 1 })}
    >
      <Txt kind="title" tone="brand" style={{ textAlign: "center", lineHeight: 30 }}>{title}</Txt>
    </Pressable>
  );
  return (
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => onChange(Math.min(max, Math.max(min, value + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}
      style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
      {btn("+", Math.min(max, value + 1), value >= max, "زيادة")}
      <Txt kind="heading" style={{ minWidth: 36, textAlign: "center", writingDirection: "ltr" }}>{value}</Txt>
      {btn("−", Math.max(min, Math.min(max, value - 1)), value <= min, "إنقاص")}
    </View>
  );
}

// Cart entry in the header: the count pops when it changes (not when reduced motion is on).
export function CartButton({ count, onPress, icon = "bag", compact = false }: { count: number; onPress: () => void; icon?: StorefrontOptions["cartIcon"]; compact?: boolean }) {
  const color = usePalette();
  const reduced = useReducedMotion();
  const pop = useSharedValue(1);
  const prev = React.useRef(count);
  React.useEffect(() => {
    if (prev.current !== count) {
      if (!reduced) {
        pop.set(1.35);
        pop.set(timing(1, 260));
      }
      prev.current = count;
    }
  }, [count, pop, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={count ? `السلة، ${count} قطعة` : "السلة فارغة"} onPress={onPress}
      style={{ minWidth: touch, minHeight: touch, borderRadius: radius.pill, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center", flexDirection: "row-reverse", gap: space.xs, paddingHorizontal: compact ? space.sm : space.md }}>
      {({ pressed }) => <>
        <CartMark count={count} icon={icon} pressed={pressed} />
        {!compact && <Txt kind="small" tone="brand" style={{ fontFamily: "ArabicBold" }}>السلة</Txt>}
        {count > 0 && (
          <Animated.View style={[style, compact && { position: "absolute", top: -2, left: -3 }, { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: color.brand, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 }]}>
            <Txt kind="caption" tone="onBrand" maxFontSizeMultiplier={1} style={{ textAlign: "center", fontFamily: "ArabicBold", lineHeight: 20 }}>{count}</Txt>
          </Animated.View>
        )}
      </>}
    </Pressable>
  );
}
