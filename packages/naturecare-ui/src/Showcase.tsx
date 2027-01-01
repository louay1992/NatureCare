// «معرض الزبائن»: the pieces a showcase is drawn with, shared by the seller's apps (her «كما يراه الزبون» and «تحرير»)
// and, from phase 2, the customer app itself, so what she previews is what her customers get.
//
// Motion map (durations from ./motion; curves ease out unless named):
//   - The cover arrives with the screen: fades in and rises 10 points over `enter` (280ms). A new cover colour cross-fades
//     over the old one in `feedback` (180ms) instead of snapping, so choosing among the five reads as a preview. A second
//     pick inside that fade fades over the cover that was fading in (the one on screen), never back over the one before.
//   - The flower watermark turns a few degrees as the cover arrives (once; it is not a loop).
//   - Tiles arrive in reading order: each fades and rises 8 points over `enter`, 45ms after the one before, capped at the
//     sixth tile (225ms), so a long section never waits on its tail.
//   - A tile, a routine step and the routine's add button press to 0.97 in 120ms and come back in 180ms (pressTo:
//     instant under reduced motion, still visible).
//   - With an `arrivalKey` (the customer store passes its code) all of the above plays once per session, the first time
//     the key is drawn: Back from a product, a filter or a search mounts a showcase she has already seen, so its cover,
//     tiles, routines and offer tags appear in place (no rise, no turn, no stagger, no pop, no shine). Without a key, on
//     every mount (the seller's own screens).
// Reduced motion: no rise, no turn, no stagger; the cross-fade stays (opacity only) at 120ms.
import { ViewportImage as Image } from "./ImageWindow";
import React, { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { GradientFill } from "./GradientFill";
import { MeaningBadge } from "./Badge";
import { OfferBadge, OfferTerms } from "./OfferPitch";
import { WasPrice } from "./OfferPrice";
import { NatureCareFlower } from "./Flower";
import { duration, ease, native, pressTo } from "./motion";
import { useArrival } from "./useArrival";
import { useReduceMotion, useUITheme, type Meaning } from "./theme";
import { T, rtlRow, useType } from "./internal";
import { landRun } from "./readableFade";
import { SHOWCASE_COVERS, type ShowcaseCover as CoverKey } from "./showcase";

const STAGGER_CAP = 5;
// The offer tags that also shine as the grid arrives: the first two cards, so no more than a third of what is on screen
// moves at once (the motion-design 1/3 rule); the others pop in quietly.
const SHINES = 2;

// The showcases whose arrival has played this session, by `arrivalKey` (as OfferPrice keeps its `drawn` lines).
const arrived = new Set<string>();

/** Whether this mount plays its arrival: always without a key; with one, only in the first commit that draws it.
 *  Decided once, on the first render, so everything in that first commit arrives together and later mounts are still. */
function useArrives(arrivalKey?: string) {
  const [arrives] = useState(() => !arrivalKey || !arrived.has(arrivalKey));
  useEffect(() => { if (arrivalKey) arrived.add(arrivalKey); }, [arrivalKey]);
  return arrives;
}

/** The band at the top of a showcase: her name, her line, the state of the store and room for actions under it.
 *  `photo` (a picture she uploaded) covers the colour band under a dark wash, so the text keeps light ink on it; `avatar`
 *  is her own photo, a circle beside her name. */
export function ShowcaseCover({ name, bio, welcome, cover, status, photo, avatar, children, arrivalKey, testID }: {
  name: string; bio?: string; welcome?: string; cover: CoverKey; status?: { label: string; meaning: Meaning };
  photo?: string | null; avatar?: string | null; children?: ReactNode; testID?: string;
  /** Arrive once per session for this key (the customer store's code); without it, on every mount. */
  arrivalKey?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const arrives = useArrives(arrivalKey);
  const arrival = useArrival(0, 10, arrives);
  const palette = SHOWCASE_COVERS[cover] ?? SHOWCASE_COVERS.leaf;
  // The cover she just left stays under the new one while it fades in.
  const [under, setUnder] = useState(palette);
  // The cover drawn on top: the one fading in, or the one settled.
  const top = useRef(palette);
  const fresh = useRef(new Animated.Value(1)).current;
  const turn = useRef(new Animated.Value(reduced || !arrives ? 1 : 0)).current;
  useEffect(() => {
    if (reduced || !arrives) return;
    Animated.timing(turn, { toValue: 1, duration: duration.screen * 2, easing: ease.out, useNativeDriver: native }).start();
  }, [turn, reduced, arrives]);
  // Before paint, so the new cover never shows at full strength for a frame before its fade starts. A second pick inside
  // the 180ms fade lays the cover that was fading in (the one on screen) under the new one, instead of dropping back to
  // the cover before it; after a finished fade that cover is already `under`, so this changes nothing.
  useLayoutEffect(() => {
    if (top.current === palette) { fresh.setValue(1); return; }
    setUnder(top.current);
    top.current = palette;
    fresh.setValue(0);
    return landRun(Animated.timing(fresh, { toValue: 1, duration: reduced ? duration.press : duration.feedback, easing: ease.out, useNativeDriver: native }),
      () => { fresh.setValue(1); setUnder(palette); }, duration.feedback);
  }, [palette, fresh, reduced]);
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

/** A collection opened by the photo she chose for it: the picture beside its name. The words keep their own ground, so they
 *  read whatever the picture is. */
export function CollectionCover({ title, note, image, testID }: { title: string; note?: string; image?: string; testID?: string }) {
  const theme = useUITheme();
  return (
    <View testID={testID} style={[rtlRow, { minHeight: 116, borderRadius: theme.radius.lg, borderCurve: "continuous", overflow: "hidden", backgroundColor: theme.brandSoft } as ViewStyle]}>
      <View style={{ flex: 1, minWidth: 0, padding: 16, gap: 2 }}>
        <T size={19} bold color={theme.brand} accessibilityRole="header">{title}</T>
        {!!note && <T size={13} color={theme.inkSoft}>{note}</T>}
      </View>
      <View style={{ width: 132, alignSelf: "stretch", backgroundColor: "#ffffff" }}>
        {!!image && <Image source={{ uri: image }} resizeMode="contain" accessibilityIgnoresInvertColors style={{ position: "absolute", top: 6, right: 6, bottom: 6, left: 6 }} />}
      </View>
    </View>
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
/** A product's offer on its card: the tag over the picture and the terms under the price (./OfferPitch). */
export type TileOffer = { label: string; spoken: string; terms: string; saving?: string; tone?: "deal" | "brand"; icon?: ReactNode; termsIcon?: ReactNode };

export function ShowcaseTile({ name, image, price, was, badge, offer, dimmed = false, index = 0, width, onPress, footer, accessibilityHint, arrivalKey, testID }: {
  name: string; image?: string; price?: string | null; was?: string | null; badge?: { label: string; meaning: Meaning };
  /** Her offer or NatureCare's: it pops in with the card and sweeps once, and its terms say what she gets. */
  offer?: TileOffer;
  dimmed?: boolean; index?: number; width: number; onPress?: () => void; footer?: ReactNode; accessibilityHint?: string; testID?: string;
  /** Arrive (and pop and shine the offer tag) once per session for this key; later mounts are in place. */
  arrivalKey?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const { px } = useType();
  const arrives = useArrives(arrivalKey);
  const arrival = useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 8, arrives);
  const scale = useRef(new Animated.Value(1)).current;
  const label = [name, price ?? "", badge?.label ?? "", offer && !dimmed ? [offer.spoken, offer.saving].filter(Boolean).join("، ") : ""].filter(Boolean).join("، ");
  const body = (
    <View style={{ gap: 6 }}>
      <View style={{ width: "100%", aspectRatio: 1, borderRadius: theme.radius.md, overflow: "hidden", backgroundColor: theme.surfaceAlt }}>
        {image ? <Image source={{ uri: image }} accessibilityIgnoresInvertColors resizeMode="cover"
          style={{ width: "100%", height: "100%", opacity: dimmed ? 0.5 : 1 }} />
          : <View style={{ flex: 1, alignItems: "center", justifyContent: "center", opacity: 0.5 }}>
            <NatureCareFlower size={44} side={false} label="" />
          </View>}
        <View pointerEvents="none" style={{ position: "absolute", top: 8, right: 8, maxWidth: "88%", gap: 4, alignItems: "flex-end" }}>
          {offer && !dimmed && <OfferBadge label={offer.label} spoken={offer.spoken} icon={offer.icon} tone={offer.tone}
            delay={Math.min(index, STAGGER_CAP) * duration.stagger + duration.enter} shine={arrives && index < SHINES} still={!arrives}
            testID={testID ? `offer-of-${testID}` : undefined} />}
          {badge && <MeaningBadge label={badge.label} meaning={badge.meaning} icon />}
        </View>
      </View>
      <T size={14} bold numberOfLines={2} style={{ minHeight: Math.round(px(14) * 1.5) * 2 }}>{name}</T>
      <View style={[rtlRow, { gap: 6, flexWrap: "wrap" }]}>
        <T size={15} bold color={price ? theme.brand : theme.inkSoft}>{price ?? "بلا سعر بعد"}</T>
        {!!was && <WasPrice text={was} />}
      </View>
      {/* A product she cannot order now offers nothing: its card is dimmed, and its tag and terms leave with it. */}
      {offer && !dimmed && !!offer.terms && <OfferTerms text={offer.terms} saving={offer.saving} icon={offer.termsIcon} tone={offer.tone}
        testID={testID ? `terms-of-${testID}` : undefined} />}
      {footer}
    </View>
  );
  return (
    <Animated.View style={[{ width }, arrival]} testID={testID}>
      {onPress ? (
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={accessibilityHint}
          onPressIn={() => pressTo(scale, 0.97, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.feedback, reduced)}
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

/** One step of a routine as drawn: her word for it («غسول»), the product, what it costs now (and before an offer). */
export type RoutineStepCard = {
  key: string; label: string; name: string; image?: string; price?: string | null; was?: string | null;
  /** A product her customers will not see («تحرير» only): greyed, with why under its name. */
  dimmed?: boolean; note?: string; onPress?: () => void; hint?: string; testID?: string;
  /** The step's number in the app's own digits; plain ones without it. */
  number?: string;
};

/** «روتيني»: a routine of hers as numbered steps down a rail, what the whole costs, what its offers save, and the one
 *  button that adds it all. The customer app draws the same card; her «تحرير» puts her action (`edit`) in its header.
 *  Motion: the card arrives as a tile does; its steps follow in reading order, 45ms apart (capped at the sixth), each
 *  rising 6 points; the add button presses to 0.97. With `arrivalKey`, once per session (as a tile). Reduced motion:
 *  no rise, no stagger. */
export function ShowcaseRoutine({ title, count, note, steps, total, was, saving, add, edit, arrivalKey, testID }: {
  title: string; count?: string; note?: string; steps: RoutineStepCard[];
  total?: string | null; was?: string | null; saving?: string | null;
  add?: { label: string; onPress: () => void; hint?: string; done?: boolean; testID?: string };
  edit?: ReactNode; testID?: string;
  /** Arrive once per session for this key; later mounts are in place. */
  arrivalKey?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const arrives = useArrives(arrivalKey);
  const arrival = useArrival(0, 8, arrives);
  const scale = useRef(new Animated.Value(1)).current;
  return (
    <Animated.View testID={testID} style={[{ backgroundColor: theme.surface, borderRadius: theme.radius.lg, borderWidth: 1,
      borderColor: theme.line, padding: 16, gap: 12, borderCurve: "continuous" } as ViewStyle, arrival]}>
      <View style={{ gap: 4 }}>
        <View style={[rtlRow, { justifyContent: "space-between", gap: 8, minHeight: 44 }]}>
          <View style={[rtlRow, { gap: 8, flexShrink: 1 }]}>
            <T size={17} bold accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</T>
            {!!count && <View style={{ backgroundColor: theme.brandSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 }}>
              <T size={12} bold color={theme.brand}>{count}</T>
            </View>}
          </View>
          {edit}
        </View>
        {!!note && <T size={13} color={theme.inkSoft}>{note}</T>}
      </View>
      <View accessibilityRole={"list" as never}>
        {steps.map((step, index) => <RoutineStep key={step.key} step={step} index={index} last={index === steps.length - 1} arrives={arrives} />)}
      </View>
      {(!!total || !!add) && <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 12 }}>
        {!!total && <View style={[rtlRow, { justifyContent: "space-between", gap: 8, flexWrap: "wrap" }]}>
          <T size={14} bold>الروتين كاملاً</T>
          <View style={[rtlRow, { gap: 6, flexWrap: "wrap" }]}>
            <T size={17} bold color={theme.brand}>{total}</T>
            {!!was && <WasPrice text={was} size={13} />}
          </View>
        </View>}
        {!!saving && <View style={{ alignSelf: "flex-end", backgroundColor: theme.successSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
          <T size={13} bold color={theme.success}>{saving}</T>
        </View>}
        {!!add && <Pressable onPress={add.onPress} accessibilityRole="button" accessibilityLabel={add.label} accessibilityHint={add.hint}
          accessibilityState={{ selected: !!add.done }} testID={add.testID}
          onPressIn={() => pressTo(scale, 0.97, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.feedback, reduced)}>
          <Animated.View style={{ transform: [{ scale }], minHeight: 48, borderRadius: 999, alignItems: "center", justifyContent: "center",
            paddingHorizontal: 16, backgroundColor: add.done ? theme.successSoft : theme.brand }}>
            <T size={15} bold center color={add.done ? theme.success : theme.onBrand}>{add.label}</T>
          </Animated.View>
        </Pressable>}
      </View>}
    </Animated.View>
  );
}

function RoutineStep({ step, index, last, arrives = true }: { step: RoutineStepCard; index: number; last: boolean; arrives?: boolean }) {
  const theme = useUITheme();
  // A narrow phone or larger text: the price goes under the name, so the name keeps its two lines whole.
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 380 || fontScale >= 1.2;
  const price = (
    <View style={stacked ? [rtlRow, { gap: 6, flexWrap: "wrap" }] : { alignItems: "flex-start", gap: 2 }}>
      <T size={14} bold color={step.price ? theme.brand : theme.inkSoft}>{step.price ?? "—"}</T>
      {!!step.was && <WasPrice text={step.was} />}
    </View>
  );
  const arrival = useArrival(Math.min(index, STAGGER_CAP) * duration.stagger, 6, arrives);
  const reduced = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const number = step.number ?? String(index + 1);
  const label = [`الخطوة ${number}`, step.label, step.name, step.price ?? "", step.note ?? ""].filter(Boolean).join("، ");
  const body = (
    <View style={[rtlRow, { flex: 1, gap: 10, paddingBottom: last ? 0 : 14, alignItems: "center" }]}>
      {/* A step her customers will not see greys its picture only, as a tile does: its words keep their full contrast. */}
      <View style={{ width: 52, height: 52, borderRadius: theme.radius.md, overflow: "hidden", backgroundColor: theme.surfaceAlt, opacity: step.dimmed ? 0.5 : 1 }}>
        {step.image ? <Image source={{ uri: step.image }} accessibilityIgnoresInvertColors resizeMode="cover" style={{ width: "100%", height: "100%" }} />
          : <View style={{ flex: 1, alignItems: "center", justifyContent: "center", opacity: 0.5 }}><NatureCareFlower size={28} side={false} label="" /></View>}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {!!step.label && <T size={12} bold color={theme.brand} numberOfLines={1}>{step.label}</T>}
        <T size={14} bold numberOfLines={2}>{step.name}</T>
        {!!step.note && <T size={12} color={step.dimmed ? theme.warning : theme.inkSoft} numberOfLines={2}>{step.note}</T>}
        {stacked && price}
      </View>
      {!stacked && price}
    </View>
  );
  return (
    <Animated.View style={[rtlRow, { alignItems: "stretch", gap: 12 }, arrival]} testID={step.testID}>
      {/* The rail: the step's number, and a line down to the next one. */}
      <View style={{ width: 28, alignItems: "center" }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: theme.brand, alignItems: "center", justifyContent: "center", marginTop: 12 }}>
          <T size={13} bold center color={theme.onBrand}>{number}</T>
        </View>
        {!last && <View style={{ flex: 1, width: 2, marginTop: 4, borderRadius: 1, backgroundColor: theme.brandSoft }} />}
      </View>
      {step.onPress ? (
        <Pressable onPress={step.onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={step.hint}
          onPressIn={() => pressTo(scale, 0.97, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.feedback, reduced)}
          style={{ flex: 1, minHeight: 52 }}>
          <Animated.View style={{ flex: 1, transform: [{ scale }] }}>{body}</Animated.View>
        </Pressable>
      ) : <View accessible accessibilityLabel={label} style={{ flex: 1 }}>{body}</View>}
    </Animated.View>
  );
}

/** The width a showcase lays out in: the window less the screen's side margins, capped for wide screens. */
export function useShowcaseWidth(margin = 16, max = 1180) {
  const { width } = useWindowDimensions();
  return Math.min(width, max) - margin * 2;
}
