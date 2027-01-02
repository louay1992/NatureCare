import {Count} from "../design/interaction/Count";
import type { StorefrontOptions } from "./storefront/preferences";
import { useSound } from "../sound/SoundProvider";
import { JasmineIcon } from "../design/JasmineIcon";
import React, { useState } from "react";
import { NightDim } from "../design/NightDim";
import { useImpact } from "../design/Feedback";
import { previewUrl } from "./storefront/productsHome";
import { PixelRatio, Pressable, View } from "react-native";
import { CatalogueImage as Image } from "./imageCache/CatalogueImage";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { MeaningBadge } from "@naturecare/ui";
import { Txt } from "../design/kit";
import { radius, space, touch } from "../design/tokens";
import { usePalette, useThemeName } from "../design/Theme";
import { accentInk } from "../design/palettes";
import { timing, useReducedMotionSetting } from "../design/motion";
import { CartMark } from "../design/CartMark";
import { BagGlyph, IconBadge, bagBeat, bagTarget, useBag, useIconStyle } from "../design/icons";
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
export function StatusBadge({ status, attempt, align = "auto" }: { status: string; attempt?: string | null; align?: "start" | "end" | "auto" }) {
  return <StateBadge label={orderStatusLabel(status, attempt)} meaning={orderMeaning(status)} align={align} />;
}
// Statuses that need the marketer's attention (the captain could not finish, or nobody picked the order up yet).
export const needsFollowUp = (status: string) => ["new", "no_answer", "closed", "other"].includes(status);

export function smallPhoto(product: Product, width: number, height = width) {
  return previewUrl(product, PixelRatio.getPixelSizeForLayoutSize(width), PixelRatio.getPixelSizeForLayoutSize(height), true);
}

export function Photo({ uri, product, label, height, fit = "contain", fallback }: { fallback?: React.ReactNode; product?: Product; uri?: string; label: string; height: number; fit?: "contain" | "cover" }) {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  const [failed, setFailed] = useState<string>();
  const pixels = PixelRatio.getPixelSizeForLayoutSize(height);
  const preview = product && previewUrl(product, pixels, pixels, fit === "cover");
  const source = preview && failed !== preview && failed !== uri ? preview : uri;
  return (
    <View style={{ height, borderRadius: radius.md, backgroundColor: color.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
      {uri && failed !== uri ? (
        <Image source={{ uri: source }} accessibilityLabel={label} contentFit={fit} transition={reduced ? 0 : 160}
          recyclingKey={source} onError={() => setFailed(source)} style={{ width: "100%", height: "100%" }} />
      ) : fallback ?? (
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
      <Count><Txt kind="heading" numeric style={{ minWidth: 36, textAlign: "center", writingDirection: "ltr" }}>{value}</Txt></Count>
      {btn("−", Math.max(min, Math.min(max, value - 1)), value <= min, "إنقاص")}
    </View>
  );
}

type CartButtonProps = { jewel?: number; count: number; onPress: () => void; icon?: StorefrontOptions["cartIcon"]; compact?: boolean;
  /** Lines in the cart (the animated bag tells a new product from more of one). */
  lines?: number;
  /** The visit of the place it enters with (home), and its delay in the header's group. */
  visit?: string; delay?: number;
  /** On the catalogue's brand bar: the bar's ink, no pill, a gold count. */
  hero?: boolean;
  /** «كلاسيكي» on the brand bar: a new value plays the one pulse (the thumbnail landed); the count itself changes at once. */
  beat?: number };

// Cart entry in the header. «كلاسيكي» is the button as it was; «متحرّك وتفاعلي» draws the living bag in the same box.
export function CartButton(props: CartButtonProps) {
  const style = useIconStyle();
  return style === "animated" ? <AnimatedCartButton {...props} /> : <ClassicCartButton jewel={props.jewel} count={props.count} onPress={props.onPress} icon={props.icon} compact={props.compact} hero={props.hero} beat={props.beat} />;
}

/** The bag beside the count inside the cart screen. Arriving there plays the bag opening (the press led here). */
export function CartStateMark({ count, lines, icon, visit }: { count: number; lines: number; icon: StorefrontOptions["cartIcon"]; visit?: string }) {
  const style = useIconStyle();
  return style === "animated" ? <AnimatedCartState count={count} lines={lines} icon={icon} visit={visit} /> : <CartMark icon={icon} count={count} />;
}

function AnimatedCartState({ count, lines, icon, visit }: { count: number; lines: number; icon: StorefrontOptions["cartIcon"]; visit?: string }) {
  const color = usePalette();
  const bag = useBag({ count, lines, visit, item: "bag-open", entrance: "open" });
  return <View pointerEvents="none" accessible={false} style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center" }}>
    <BagGlyph state={bag.state} impact={bag.impact} shape={icon} size={26} color={color.brand} testID="brand-icon-cart-state" />
  </View>;
}

function AnimatedCartButton({ jewel, count, lines = count ? 1 : 0, onPress, icon = "bag", compact = false, visit, delay = 0, hero = false }: CartButtonProps) {
  const color = usePalette();
  const ink = hero ? color.onHero : color.brand;
  const bag = useBag({ count, lines, visit });
  const { motion, seq } = bag.state;
  // One light tap when a product lands in the bag (governed by the haptics preference), never for the flight itself.
  const impact = useImpact();
  const landed = bag.impact.motion === "add" ? bag.impact.seq : 0;
  const sound = useSound();
  React.useEffect(() => { if (landed) { impact(false); sound("add"); } }, [landed, impact, sound]);
  // The flying thumbnail lands inside this drawing (Shell measures it), not in the middle of the button and its label.
  const drawing = React.useRef<React.ComponentRef<typeof View>>(null);
  React.useEffect(() => {
    const view = drawing.current;
    bagTarget.set(view);
    return () => bagTarget.release(view);
  }, []);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={count ? `السلة، ${count} قطعة` : "السلة فارغة"} onPress={onPress}
      style={{ minWidth: touch, minHeight: touch, borderRadius: radius.pill, backgroundColor: hero || jewel ? "transparent" : color.brandSoft, alignItems: "center", justifyContent: "center", flexDirection: "row-reverse", gap: space.xs, paddingHorizontal: compact ? space.sm : space.md }}>
      {({ pressed }) => <>
        <View ref={drawing} collapsable={false} style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center" }}>
          <BagGlyph jewel={jewel} state={bag.state} impact={bag.impact} shape={icon} size={26} color={ink} pressed={pressed} delay={delay} testID="brand-icon-bag" />
        </View>
        {!compact && <Txt kind="small" tone={hero ? "onHero" : "brand"} style={{ fontFamily: "ArabicBold" }}>السلة</Txt>}
        <IconBadge count={bag.badge} tone={hero ? "gold" : "brand"} beat={bagBeat(bag.impact)} entrance={motion === "enterFull" ? { seq, delay: delay + 200 } : undefined}
          style={compact ? { position: "absolute", top: hero ? 2 : -2, left: hero ? 0 : -3 } : undefined} testID="brand-badge-bag" />
      </>}
    </Pressable>
  );
}

// Cart entry in the header: the count pops when it changes (not when reduced motion is on).
function ClassicCartButton({ jewel, count, onPress, icon = "bag", compact = false, hero = false, beat }: { jewel?: number; count: number; onPress: () => void; icon?: StorefrontOptions["cartIcon"]; compact?: boolean; hero?: boolean; beat?: number }) {
  const color = usePalette();
  const onGold = accentInk(useThemeName());
  const reduced = useReducedMotionSetting();
  const pop = useSharedValue(1);
  // On the brand bar the pulse follows the landing (`beat`), once; elsewhere every change of the count pops it.
  const trigger = beat ?? count;
  const prev = React.useRef(trigger);
  const sound = useSound();
  const counted = React.useRef(count);
  React.useEffect(() => {
    // More in the bag than before (a product added, an undo): the «added» sound with the pop.
    if (prev.current !== trigger && count > counted.current) sound("add");
    counted.current = count;
    if (prev.current !== trigger) {
      if (!reduced) {
        pop.set(1.35);
        pop.set(timing(1, 260));
      }
      prev.current = trigger;
    }
  }, [trigger, pop, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={count ? `السلة، ${count} قطعة` : "السلة فارغة"} onPress={onPress}
      style={{ minWidth: touch, minHeight: touch, borderRadius: radius.pill, backgroundColor: hero || jewel ? "transparent" : color.brandSoft, alignItems: "center", justifyContent: "center", flexDirection: "row-reverse", gap: space.xs, paddingHorizontal: compact ? space.sm : space.md }}>
      {({ pressed }) => <>
        {jewel ? <JasmineIcon name={icon==="box"?"package":icon==="basket"?"box":"bag"} size={jewel} style={{transform:[{scale:pressed?0.9:1}]}} /> : <CartMark count={count} icon={icon} pressed={pressed} ink={hero ? color.onHero : undefined} glow={hero ? "rgba(255,255,255,0.24)" : undefined} beat={hero ? beat ?? 0 : undefined} />}
        {!compact && <Txt kind="small" tone={hero ? "onHero" : "brand"} style={{ fontFamily: "ArabicBold" }}>السلة</Txt>}
        {count > 0 && (
          <Animated.View testID="cart-count" style={[style, compact && { position: "absolute", top: hero ? 2 : -2, left: hero ? 0 : -3 }, { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: hero ? color.gold : color.brand, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 }]}>
            <Count><Txt kind="caption" tone="onBrand" numeric maxFontSizeMultiplier={1} style={[{ textAlign: "center", fontFamily: "ArabicBold", lineHeight: 20 }, hero && { color: onGold }]}>{count}</Txt></Count>
          </Animated.View>
        )}
      </>}
    </Pressable>
  );
}
