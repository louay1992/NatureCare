// «معرض الزبائن»: the pieces a showcase is drawn with, shared by the seller's apps (her «كما يراه الزبون» and «تحرير»)
// and, from phase 2, the customer app itself, so what she previews is what her customers get.
//
// Motion map (durations from ./motion; curves ease out unless named):
//   - The cover arrives with the screen: fades in and rises 10 points over `enter` (280ms). A new cover colour cross-fades
//     over the old one in `feedback` (180ms) instead of snapping, so choosing among the five reads as a preview.
//   - The flower watermark turns a few degrees as the cover arrives (once; it is not a loop).
//   - Tiles arrive in reading order: each fades and rises 8 points over `enter`, 45ms after the one before, capped at the
//     sixth tile (225ms), so a long section never waits on its tail.
//   - A tile presses to 0.97 in 120ms and comes back in 120ms (pressTo: instant under reduced motion, still visible).
// Reduced motion: no rise, no turn, no stagger; the cross-fade stays (opacity only) at 120ms.
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Image, Pressable, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { GradientFill } from "./GradientFill";
import { MeaningBadge } from "./Badge";
import { NatureCareFlower } from "./Flower";
import { duration, ease, native, pressTo } from "./motion";
import { useReduceMotion, useUITheme, type Meaning } from "./theme";
import { T, rtlRow, useType } from "./internal";
import { SHOWCASE_COVERS, type ShowcaseCover as CoverKey } from "./showcase";

const STAGGER_CAP = 5;

function useArrival(delay: number, rise: number) {
  const reduced = useReduceMotion();
  const fade = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { fade.setValue(1); return; }
    Animated.timing(fade, { toValue: 1, duration: duration.enter, delay, easing: ease.out, useNativeDriver: native }).start();
  }, [fade, delay, reduced]);
  return { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : rise, 0] }) }] };
}

/** The band at the top of a showcase: her name, her line, the state of the store and room for actions under it.
 *  `photo` (a picture she uploaded) covers the colour band under a dark wash, so the text keeps light ink on it; `avatar`
 *  is her own photo, a circle beside her name. */
export function ShowcaseCover({ name, bio, welcome, cover, status, photo, avatar, children, testID }: {
  name: string; bio?: string; welcome?: string; cover: CoverKey; status?: { label: string; meaning: Meaning };
  photo?: string | null; avatar?: string | null; children?: ReactNode; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const arrival = useArrival(0, 10);
  const palette = SHOWCASE_COVERS[cover] ?? SHOWCASE_COVERS.leaf;
  // The cover she just left stays under the new one while it fades in.
  const [under, setUnder] = useState(palette);
  const fresh = useRef(new Animated.Value(1)).current;
  const turn = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) return;
    Animated.timing(turn, { toValue: 1, duration: duration.screen * 2, easing: ease.out, useNativeDriver: native }).start();
  }, [turn, reduced]);
  useEffect(() => {
    if (under === palette) return;
    fresh.setValue(0);
    Animated.timing(fresh, { toValue: 1, duration: reduced ? 120 : duration.feedback, easing: ease.out, useNativeDriver: native })
      .start(({ finished }) => { if (finished) setUnder(palette); });
  }, [palette, under, fresh, reduced]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ["-18deg", "0deg"] });
  // On a photo the words are always light, over a wash that darkens towards them (at least 4.5:1 on any picture's middle).
  const ink = photo ? "#fffaf0" : palette.ink;
  const accent = photo ? "#f7ecd3" : palette.accent;
  return (
    <Animated.View testID={testID} style={[{ borderRadius: theme.radius.lg, overflow: "hidden", borderCurve: "continuous" } as ViewStyle, arrival]}>
      <GradientFill colors={[under.from, under.to]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} />
      <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, opacity: fresh }}>
        <GradientFill colors={[palette.from, palette.to]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} />
      </Animated.View>
      {photo ? <>
        <Image source={{ uri: photo }} resizeMode="cover" accessibilityIgnoresInvertColors
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
        <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
          <GradientFill colors={["rgba(8,24,16,0.35)", "rgba(8,24,16,0.82)"]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} />
        </View>
      </> : (
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: -28, bottom: -36, opacity: 0.16, transform: [{ rotate }] }}>
          <NatureCareFlower size={150} color={palette.ink} side={false} label="" />
        </Animated.View>
      )}
      <View style={{ padding: 18, gap: 6, minHeight: photo ? 168 : undefined, justifyContent: "flex-end" }}>
        {status && <MeaningBadge label={status.label} meaning={status.meaning} icon style={{ alignSelf: "flex-end" }} />}
        <View style={[rtlRow, { gap: 12 }]}>
          {!!avatar && <Image source={{ uri: avatar }} accessibilityIgnoresInvertColors resizeMode="cover"
            style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderColor: accent }} />}
          <T size={22} bold color={ink} accessibilityRole="header" style={{ flexShrink: 1 }}>{name}</T>
        </View>
        {!!bio && <T size={14} color={ink} style={{ opacity: 0.92 }}>{bio}</T>}
        {!!welcome && <T size={13} bold color={accent}>{welcome}</T>}
        {children}
      </View>
    </Animated.View>
  );
}

/** The width of one tile in a grid that fills `width` with `gap` between tiles: two on a phone, more as it widens. */
export function tileColumns(width: number) {
  return width >= 1100 ? 5 : width >= 840 ? 4 : width >= 560 ? 3 : 2;
}

/** Tiles in right-to-left rows. `width` is the room the grid has (the screen less its margins). */
export function ShowcaseGrid({ width, gap = 12, children }: { width: number; gap?: number; children: (tileWidth: number) => ReactNode }) {
  const columns = tileColumns(width);
  const tile = Math.floor((width - gap * (columns - 1)) / columns);
  return <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap }}>{children(tile)}</View>;
}

/** One product as a customer sees it: photo, name, the price she pays (and the usual one under an offer), and in
 *  «تحرير» the seller's badge and actions under it. `dimmed` greys the photo of a product customers will not see. */
export function ShowcaseTile({ name, image, price, was, badge, dimmed = false, index = 0, width, onPress, footer, accessibilityHint, testID }: {
  name: string; image?: string; price?: string | null; was?: string | null; badge?: { label: string; meaning: Meaning };
  dimmed?: boolean; index?: number; width: number; onPress?: () => void; footer?: ReactNode; accessibilityHint?: string; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const { px } = useType();
  const arrival = useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 8);
  const scale = useRef(new Animated.Value(1)).current;
  const label = [name, price ?? "", badge?.label ?? ""].filter(Boolean).join("، ");
  const body = (
    <View style={{ gap: 6 }}>
      <View style={{ width: "100%", aspectRatio: 1, borderRadius: theme.radius.md, overflow: "hidden", backgroundColor: theme.surfaceAlt }}>
        {image ? <Image source={{ uri: image }} accessibilityIgnoresInvertColors resizeMode="cover"
          style={{ width: "100%", height: "100%", opacity: dimmed ? 0.5 : 1 }} />
          : <View style={{ flex: 1, alignItems: "center", justifyContent: "center", opacity: 0.5 }}>
            <NatureCareFlower size={44} side={false} label="" />
          </View>}
        {badge && <MeaningBadge label={badge.label} meaning={badge.meaning} icon style={{ position: "absolute", top: 8, right: 8, maxWidth: "88%" }} />}
      </View>
      <T size={14} bold numberOfLines={2} style={{ minHeight: Math.round(px(14) * 1.5) * 2 }}>{name}</T>
      <View style={[rtlRow, { gap: 6, flexWrap: "wrap" }]}>
        <T size={15} bold color={price ? theme.brand : theme.inkSoft}>{price ?? "بلا سعر بعد"}</T>
        {!!was && <T size={12} color={theme.inkSoft} style={{ textDecorationLine: "line-through" }}>{was}</T>}
      </View>
      {footer}
    </View>
  );
  return (
    <Animated.View style={[{ width }, arrival]} testID={testID}>
      {onPress ? (
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={accessibilityHint}
          onPressIn={() => pressTo(scale, 0.97, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.press, reduced)}
          style={{ borderRadius: theme.radius.md }}>
          <Animated.View style={{ transform: [{ scale }] }}>{body}</Animated.View>
        </Pressable>
      ) : <View accessible accessibilityLabel={label}>{body}</View>}
    </Animated.View>
  );
}

/** A section's title with its count, and an action at the far end (left, in right-to-left). */
export function ShowcaseSectionHeader({ title, count, action, style }: { title: string; count?: number; action?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useUITheme();
  return (
    <View style={[rtlRow, { justifyContent: "space-between", gap: 8, minHeight: 44 }, style]}>
      <View style={[rtlRow, { gap: 8, flexShrink: 1 }]}>
        <T size={17} bold accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</T>
        {count != null && <View style={{ backgroundColor: theme.brandSoft, borderRadius: 999, paddingHorizontal: 8, minWidth: 26, alignItems: "center" }}>
          <T size={12} bold color={theme.brand} center>{String(count)}</T>
        </View>}
      </View>
      {action}
    </View>
  );
}

/** The width a showcase lays out in: the window less the screen's side margins, capped for wide screens. */
export function useShowcaseWidth(margin = 16, max = 1180) {
  const { width } = useWindowDimensions();
  return Math.min(width, max) - margin * 2;
}
