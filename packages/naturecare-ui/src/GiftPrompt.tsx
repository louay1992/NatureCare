// «هدية مجانية»: the window that asks what to do with a gift offer's present, as soon as the product that brings it
// reaches the cart (owner, 7 December 2026): «منتج «زيت الأرغان» الذي أضفتِه للسلة مؤهل للحصول على منتج «ماء الورد»
// بشكل مجاني», with «إضافة للسلة» and «تجاهل العرض» (words: giftPromptCopy). It is the kit's Celebration window, with a
// gift box for its art: the box opens and the present rises out of it, showing the gift's own picture.
//
// Motion (development plan §8; seen when a gift offer's product is added, a few times a day at most):
//  - the window: Celebration's own entrance and exit (scrim 280ms, the card on a gentle spring, out in 200ms). The
//    actions work from the first frame.
//  - once the card has nearly landed (`entered`), the lid pops up above the box and tips its start edge (the right) up
//    by 10° (380ms, ease.pop: the one overshoot); 90ms later the present rises out of the box (its picture in a gold
//    ring: 0.55 of its size up, scale 0.86 → 1, opacity 0 → 1, 420ms, ease.out), from behind the box's front so it is
//    seen coming out; as it arrives three gold sparkles twinkle once around it, 70ms apart, and the window's gold ring
//    breathes once (`onPop` → Celebration's pulse).
//  - reduced motion (app or system): the box open and the present in place at once; no sparkles, no ring.
import React, { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Image, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { Celebration, type CelebrationArtState } from "./Celebration";
import { ease, native } from "./motion";
import { landRun } from "./readableFade";
import { useUITheme } from "./theme";
import { withAlpha } from "./color";
import type { giftPromptCopy } from "./freeOffer";

export type GiftPromptCopy = ReturnType<typeof giftPromptCopy>;

export const giftPromptTiming = { lid: 380, riseAfter: 90, rise: 420, sparkleAfter: 380, sparkle: 660 } as const;

// Around the present: [x from its centre, y from its centre, size], each a share of its size.
const SPARKLES = [[-0.78, -0.18, 0.2], [0.74, 0.12, 0.16], [0.42, -0.66, 0.13]] as const;

export function GiftBoxArt({ image, fallback, height, width, entered, reduced, onPop }: {
  /** The gift's picture; without one, `fallback` in a gold disc. */
  image?: string | null;
  fallback?: (color: string) => ReactNode;
  height: number; width: number; entered: boolean; reduced: boolean;
  /** The present has arrived (the host breathes its ring once). Never with reduced motion. */
  onPop?: () => void;
}) {
  const theme = useUITheme();
  const h = height, w = Math.min(width, Math.round(h * 1.3));
  const bw = Math.round(h * 0.5), bh = Math.round(h * 0.3), lidH = Math.round(h * 0.1), lidW = bw + Math.round(h * 0.06);
  const bowH = Math.round(h * 0.09), d = Math.round(h * 0.36), band = Math.round(bw * 0.16);
  // The box stands on the hero's hill; the present's foot rests just inside it; the open lid floats above the present.
  const bodyTop = h - 16 - bh, lidTop = bodyTop - lidH, photoTop = bodyTop + Math.round(h * 0.04) - d;
  const lift = photoTop - Math.round(h * 0.025) - lidH - lidTop;
  const fill = theme.brandFill ?? theme.brand;
  const open = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const rise = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const spark = useRef(new Animated.Value(0)).current;
  const pop = useRef(onPop);
  pop.current = onPop;

  useEffect(() => {
    if (reduced) { open.setValue(1); rise.setValue(1); spark.setValue(0); return; }
    if (!entered) return;
    open.setValue(0); rise.setValue(0); spark.setValue(0);
    const t = giftPromptTiming;
    const timer = setTimeout(() => pop.current?.(), t.sparkleAfter);
    const run = Animated.parallel([
      Animated.timing(open, { toValue: 1, duration: t.lid, easing: ease.pop, useNativeDriver: native }),
      Animated.sequence([Animated.delay(t.riseAfter), Animated.timing(rise, { toValue: 1, duration: t.rise, easing: ease.out, useNativeDriver: native })]),
      Animated.sequence([Animated.delay(t.sparkleAfter), Animated.timing(spark, { toValue: 1, duration: t.sparkle, easing: ease.out, useNativeDriver: native })]),
    ]);
    const land = () => { open.setValue(1); rise.setValue(1); spark.setValue(0); }, stop = landRun(run, land, t.sparkleAfter + t.sparkle);
    // Interrupted (the window closes mid-way): land on the open box instead of freezing half way.
    return () => { clearTimeout(timer); stop(); land(); };
  }, [entered, reduced, open, rise, spark]);

  const cx = w / 2, cy = photoTop + d / 2;
  const loop = (side: 1 | -1) => {
    const x = lidW / 2, y = bowH;
    return `M${x} ${y} C${x + side * bowH * 1.5} ${y - bowH * 1.25} ${x + side * bowH * 1.9} ${y - bowH * 0.1} ${x} ${y}Z`;
  };
  return (
    <View style={{ width: w, height: h }} accessible={false}>
      {/* The present, behind the box's front so it is seen coming out of it. */}
      <Animated.View style={{
        position: "absolute", left: cx - d / 2, top: photoTop, width: d, height: d, borderRadius: d / 2, borderWidth: 3, borderColor: theme.gold,
        backgroundColor: image ? theme.surface : theme.goldSoft, alignItems: "center", justifyContent: "center", overflow: "hidden",
        opacity: rise.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }),
        transform: [
          { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [Math.round(d * 0.55), 0] }) },
          { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) },
        ],
      }}>
        {image ? <Image source={{ uri: image }} accessible={false} resizeMode="cover" style={{ width: d - 6, height: d - 6, borderRadius: (d - 6) / 2 }} />
          : fallback?.(theme.goldInk)}
      </Animated.View>
      {/* The box's front: the brand green with the gold ribbon down its middle and a soft shade under the lid. */}
      <Svg width={bw} height={bh} style={{ position: "absolute", left: cx - bw / 2, top: bodyTop }} accessible={false} aria-hidden>
        <Rect x={0} y={0} width={bw} height={bh} rx={Math.round(h * 0.03)} fill={fill} />
        <Rect x={0} y={0} width={bw} height={Math.round(bh * 0.16)} fill={withAlpha("#000000", 0.14)} />
        <Rect x={(bw - band) / 2} y={0} width={band} height={bh} fill={theme.gold} />
      </Svg>
      {/* The lid with its bow, above everything; it pops up over the present and tips its start edge up. */}
      <Animated.View style={{
        position: "absolute", left: cx - lidW / 2, top: lidTop - bowH, width: lidW, height: lidH + bowH,
        transform: [
          { translateY: open.interpolate({ inputRange: [0, 1], outputRange: [0, lift] }) },
          { rotate: open.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-10deg"] }) },
        ],
      }}>
        <Svg width={lidW} height={lidH + bowH} accessible={false} aria-hidden>
          <Path d={loop(-1)} fill={theme.gold} />
          <Path d={loop(1)} fill={theme.gold} />
          <Circle cx={lidW / 2} cy={bowH - bowH * 0.08} r={Math.max(3, bowH * 0.26)} fill={theme.goldInk} />
          <Rect x={0} y={bowH} width={lidW} height={lidH} rx={Math.round(h * 0.025)} fill={fill} />
          <Rect x={Math.round(h * 0.02)} y={bowH + 2} width={lidW - Math.round(h * 0.04)} height={2} rx={1} fill={withAlpha(theme.onBrand, 0.22)} />
          <Rect x={(lidW - band) / 2} y={bowH} width={band} height={lidH} fill={theme.gold} />
        </Svg>
      </Animated.View>
      {/* Three sparkles twinkle once as the present arrives. */}
      {!reduced && SPARKLES.map(([x, y, s], i) => {
        const size = Math.max(8, Math.round(d * s)), at = i * 0.12;
        return (
          <Animated.View key={i} pointerEvents="none" style={{
            position: "absolute", left: cx + x * d - size / 2, top: cy + y * d - size / 2, width: size, height: size,
            opacity: spark.interpolate({ inputRange: [0, at, at + 0.28, at + 0.7, 1], outputRange: [0, 0, 1, 0, 0] }),
            transform: [{ scale: spark.interpolate({ inputRange: [0, at, at + 0.28, 1], outputRange: [0.4, 0.4, 1, 0.7] }) }],
          }}>
            <Svg width={size} height={size} viewBox="0 0 20 20" accessible={false} aria-hidden>
              <Path d="M10 0 C11 7 13 9 20 10 C13 11 11 13 10 20 C9 13 7 11 0 10 C7 9 9 7 10 0Z" fill={theme.gold} />
            </Svg>
          </Animated.View>
        );
      })}
    </View>
  );
}

/** The window itself. Closing it (X, Android Back, a tap outside) keeps the gift, as the offer applies by itself: only
 *  «تجاهل العرض» leaves it out, and the cart can still bring it back. */
export function GiftPrompt({ visible, copy, image, fallback, onAdd, onIgnore, onClose, onShown, onHidden, testID = "gift-prompt" }: {
  visible: boolean;
  copy: GiftPromptCopy;
  image?: string | null;
  fallback?: (color: string) => ReactNode;
  onAdd: () => void;
  onIgnore: () => void;
  onClose: () => void;
  /** The window starts to open: the app plays its haptic (its preference). */
  onShown?: () => void;
  onHidden?: () => void;
  testID?: string;
}) {
  const [pulse, setPulse] = useState(0);
  const breathe = useCallback(() => setPulse((n) => n + 1), []);
  const art = useCallback((state: CelebrationArtState) => (
    <GiftBoxArt image={image} fallback={fallback} height={state.heroHeight} width={state.width} entered={state.entered} reduced={state.reduced} onPop={breathe} />
  ), [image, fallback, breathe]);
  return (
    <Celebration visible={visible} testID={testID} eyebrow={copy.eyebrow} title={copy.title} body={copy.body} note={copy.note}
      label={`${copy.eyebrow}. ${copy.body}`} art={art} pulse={pulse} closeLabel={copy.close}
      onClose={onClose} onShown={onShown} onHidden={() => { setPulse(0); onHidden?.(); }}
      primary={{ label: copy.add, hint: copy.addHint, onPress: onAdd, testID: `${testID}-add` }}
      secondary={{ label: copy.ignore, hint: copy.ignoreHint, onPress: onIgnore, testID: `${testID}-ignore` }} />
  );
}
