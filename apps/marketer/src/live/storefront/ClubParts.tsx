// Pieces of the NatureCare club screen (screens/Programme.tsx): the store offer card with its admin tag, the loading
// skeleton shaped like the store, and the points history grouped by day. Rows and cards are memoised with stable
// callbacks from the screen, so a favourite toggle or a minute tick re-renders only what changed.
import React, { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, cubicBezier, ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { CatalogueImage as Image } from "../imageCache/CatalogueImage";
import { LinearGradient } from "expo-linear-gradient";
import { BadgeMinus, BadgePlus, ChevronDown, ChevronLeft, Gift, Heart, Hourglass, RotateCcw, ShoppingBag, Sprout, Star, Undo2, type LucideIcon } from "lucide-react-native";
import { OfferTag, SkeletonBlock, useUITheme } from "@naturecare/ui";
import { Card, Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { useFeedback } from "../../design/Feedback";
import { RtlRail } from "./RtlRail";
import { usePalette, useCorners } from "../../design/Theme";
import { formatQty, isolateLtr, keepUnit, pointsCount, pointsUnit } from "../../design/format";
import { radius, shadow, space, tabular, touch } from "../../design/tokens";
import { rtlRow } from "./controls";
import { EASE_IN_OUT, EASE_OUT } from "../../design/motion";
import type { Reward } from "../programme";
import { maskMoney, offerBadge, offerBadges, rewardLabel, type OfferBadge } from "./club";
import { offerStanding } from "../plus/rewardGallery";
import { GallerySkeleton } from "../gallery/GalleryParts";
import type { RewardsLayout } from "./preferences";
import { programmeTime, recordAmountLabel, recordTone, type PointsDay, type PointsRecord } from "./pointsHistory";

// The shared tabular-digits style (design/tokens), re-exported for the Plus files that import it from here.
export { tabular };
const reduce = ReduceMotion.System;

/** Pops once when `value` changes (new points, a tier up): scale 0.88 → 1.08 → 1 with a small turn. Never loops; a
 * change during the pop retargets from the current frame. The first render only settles in from 0.92. */
export function PopOnChange({ value, children, style }: { value: string | number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const scale = useSharedValue(0.92), turn = useSharedValue(-10);
  const first = useRef(true);
  useEffect(() => {
    cancelAnimation(scale); cancelAnimation(turn);
    if (first.current) {
      first.current = false;
      scale.set(withTiming(1, { duration: 260, easing: EASE_OUT, reduceMotion: reduce }));
      turn.set(withTiming(0, { duration: 260, easing: EASE_OUT, reduceMotion: reduce }));
      return;
    }
    scale.set(withSequence(withTiming(1.08, { duration: 140, easing: EASE_OUT, reduceMotion: reduce }), withTiming(1, { duration: 180, easing: EASE_OUT, reduceMotion: reduce })));
    turn.set(withSequence(withTiming(-12, { duration: 140, easing: EASE_OUT, reduceMotion: reduce }), withTiming(0, { duration: 180, easing: EASE_OUT, reduceMotion: reduce })));
  }, [value, scale, turn]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }, { rotate: `${turn.get()}deg` }] }));
  return <Animated.View style={[style, pop]}>{children}</Animated.View>;
}

/** A filter rail whose selection is one pill sliding behind outline chips (expo-animation "tab indicator" recipe):
 * chips are measured once with onLayout and the absolutely positioned pill animates translateX and width in 150 ms (a tens-a-day action),
 * retargeting from the current frame on rapid taps. The selected state is set at once (the chosen chip fills, its label
 * stays readable); the pill only follows it, travelling under the row. */
export function FilterRail<T extends string>({ options, value, onChange }: { options: readonly (readonly [T, string])[]; value: T; onChange: (id: T) => void }) {
  const c = usePalette();
  const tick = useFeedback();
  const [layouts, setLayouts] = useState<Partial<Record<T, { x: number; width: number }>>>({});
  const x = useSharedValue(0), w = useSharedValue(0), shown = useSharedValue(0);
  const placed = useRef(false);
  const target = layouts[value];
  useEffect(() => {
    if (!target) return;
    if (!placed.current) { placed.current = true; x.set(target.x); w.set(target.width); shown.set(1); return; }
    x.set(withTiming(target.x, { duration: 150, easing: EASE_IN_OUT, reduceMotion: reduce }));
    w.set(withTiming(target.width, { duration: 150, easing: EASE_IN_OUT, reduceMotion: reduce }));
  }, [target, x, w, shown]);
  const pill = useAnimatedStyle(() => ({ opacity: shown.get(), width: w.get(), transform: [{ translateX: x.get() }] }));
  return (
    <RtlRail fade={c.ivory} reveal={target} contentContainerStyle={{ ...rtlRow, gap: space.sm, position: "relative" }}>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 4, height: 40, borderRadius: radius.pill,
        borderCurve: "continuous", backgroundColor: c.brand }, pill]} />
      {options.map(([id, label]) => {
        const active = id === value;
        return (
          <Pressable key={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }}
            onLayout={(e) => { const { x: lx, width } = e.nativeEvent.layout; setLayouts((prev) => (prev[id]?.x === lx && prev[id]?.width === width ? prev : { ...prev, [id]: { x: lx, width } })); }}
            onPress={() => { if (!active) { tick(); onChange(id); } }} style={{ minHeight: touch, justifyContent: "center" }}>
            {({ pressed }) => (
              <Animated.View style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: space.lg, borderRadius: radius.pill, borderCurve: "continuous",
                borderWidth: 1, borderColor: active ? c.brand : c.lineStrong,
                // The chosen chip fills at once, so its light label is never left on a light ground while the pill travels
                // under the row (that read as an empty chip for a few frames).
                backgroundColor: active ? c.brand : "transparent",
                transform: [{ scale: pressed ? 0.97 : 1 }], transitionProperty: "transform", transitionDuration: 100, transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1) }}>
                <Txt kind="small" tone={active ? "onBrand" : "ink"} numberOfLines={1} style={{ textAlign: "center", fontFamily: "ArabicBold" }}>{label}</Txt>
              </Animated.View>
            )}
          </Pressable>
        );
      })}
    </RtlRail>
  );
}

/** An accordion body that measures its content and animates its height (and opacity), so the content below glides
 * instead of jumping. Opens in 220 ms, closes in 160 ms, ease-out, interruptible; reduced motion snaps. The content is
 * mounted on first open only, and hidden from screen readers and touches while closed. */
export function Collapsible({ open, children, gap = 0 }: { open: boolean; children: ReactNode; gap?: number }) {
  const [measured, setMeasured] = useState(0);
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  const height = useSharedValue(0), fade = useSharedValue(0);
  // Open from the start: appear in place. Opened by a tap: grow from 0 once the content is measured.
  const snap = useRef(open);
  useEffect(() => {
    if (!measured && open) return;
    const target = open ? measured : 0;
    if (snap.current) { snap.current = false; height.set(target); fade.set(open ? 1 : 0); return; }
    height.set(withTiming(target, { duration: open ? 220 : 160, easing: EASE_OUT, reduceMotion: reduce }));
    fade.set(withTiming(open ? 1 : 0, { duration: open ? 220 : 120, easing: EASE_OUT, reduceMotion: reduce }));
  }, [open, measured, height, fade]);
  const style = useAnimatedStyle(() => ({ height: height.get(), opacity: fade.get() }));
  if (!opened) return null;
  return (
    <Animated.View style={[{ overflow: "hidden" }, style]} pointerEvents={open ? "auto" : "none"}
      accessibilityElementsHidden={!open} importantForAccessibility={open ? "auto" : "no-hide-descendants"} aria-hidden={!open}>
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, gap }}
        onLayout={(e) => { const next = Math.ceil(e.nativeEvent.layout.height); setMeasured((m) => (m === next ? m : next)); }}>
        {children}
      </View>
    </Animated.View>
  );
}

/** The disclosure chevron of an accordion: turns 180° in 180 ms, interruptible (a second tap retargets). */
export function AnimatedChevron({ open, color, size = 18 }: { open: boolean; color: string; size?: number }) {
  const turn = useSharedValue(open ? 180 : 0);
  useEffect(() => { turn.set(withTiming(open ? 180 : 0, { duration: 180, easing: EASE_OUT, reduceMotion: reduce })); }, [open, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return <Animated.View accessible={false} pointerEvents="none" style={style}><ChevronDown color={color} size={size} aria-hidden /></Animated.View>;
}

/** `label`: the reward's name as it may be read out (NatureCare Plus masks amounts in it while they are hidden). */
export function RewardArt({ reward, compact = false, featured = false, label }: { reward: Reward; compact?: boolean; featured?: boolean; label?: string }) {
  const c = usePalette();
  const size = compact ? 64 : 140;
  return reward.image_url ? (
    <Image source={{ uri: reward.image_url }} accessibilityLabel={label ?? reward.name} contentFit="contain" transition={0}
      style={{ width: compact ? 64 : "100%", height: size, borderRadius: radius.md, borderCurve: "continuous", backgroundColor: featured ? c.goldSoft : c.surfaceAlt }} />
  ) : (
    <LinearGradient colors={[featured ? c.goldSoft : c.brandSoft, c.surfaceAlt]}
      style={{ height: size, width: compact ? 64 : "100%", borderRadius: radius.md, borderCurve: "continuous", alignItems: "center", justifyContent: "center" }}>
      <Gift color={featured ? c.goldInk : c.brand} size={compact ? 30 : 48} strokeWidth={1.6} aria-hidden />
    </LinearGradient>
  );
}

const tagIcons: Record<OfferBadge, LucideIcon> = { featured: Star, new: Sprout, limited: Hourglass };
export function RewardTag({ badge }: { badge: OfferBadge }) {
  const theme = useUITheme();
  const tag = offerBadges[badge];
  const Icon = tagIcons[badge];
  const ink = tag.tone === "gold" ? theme.goldInk : tag.tone === "brand" ? theme.brand : theme.warning;
  return <OfferTag label={tag.label} tone={tag.tone} accessibilityLabel={`عرض ${tag.label}`} icon={<Icon size={12} color={ink} strokeWidth={2} aria-hidden />} />;
}

export const rewardCategory = (r: Reward) =>
  r.category === "sales" ? "أدوات تساعدكِ على البيع" : r.kind === "voucher"?"قسيمة جائزة":r.kind === "cash" ? "رصيد مالي" : r.kind === "product" ? "منتج NatureCare" : "هدية أو خدمة";

/** Where she stands with this offer, in one honest line (shared with the cards gallery: plus/rewardGallery.ts). */
export { rewardStanding } from "../plus/rewardGallery";

type OfferProps = { reward: Reward; available: number; favourite: boolean; club: boolean; busy: boolean;
  /** Amounts hidden (or the wallet locked): a cash reward is named «رصيد للمحفظة», any amount in a name is masked. */
  hidden?: boolean;
  onReview: (reward: Reward) => void; onFavourite: (reward: Reward) => void };

/** The small thumbnail of a store row: the real image when there is one, otherwise a tinted icon tile. */
function RewardThumb({ reward, featured, soldOut }: { reward: Reward; featured: boolean; soldOut: boolean }) {
  const c = usePalette();
  return (
    <View accessible={false} style={{ width: 68, height: 68, borderRadius: radius.md, borderCurve: "continuous", overflow: "hidden", opacity: soldOut ? 0.45 : 1,
      backgroundColor: featured ? c.goldSoft : c.brandSoft, alignItems: "center", justifyContent: "center" }}>
      {reward.image_url
        ? <Image source={{ uri: reward.image_url }} contentFit="cover" transition={0} style={{ width: 68, height: 68 }} />
        : <Gift color={featured ? c.goldInk : c.brand} size={28} strokeWidth={1.6} aria-hidden />}
    </View>
  );
}

/** A store reward as one compact row (about 96 dp): thumbnail at the start, one tag, the title in two lines, the cost
 * and her standing on one line, the favourite heart and a chevron. The whole row opens the reward sheet. */
export const OfferCard = memo(function OfferCard({ reward: r, available, favourite, club, busy, hidden = false, onReview, onFavourite }: OfferProps) {
  const c = usePalette(), corners = useCorners();
  const badge = offerBadge(r);
  const soldOut = r.quantity <= 0;
  const featured = badge === "featured" && !soldOut;
  const standing = offerStanding(r, available);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${rewardLabel(r.name, r.kind, hidden)}، ${pointsCount(r.points)}، ${standing.text}`} accessibilityHint="يفتح تفاصيل المكافأة"
      onPress={() => onReview(r)}>
      {({ pressed }) => (
        // Featured: a gold hairline. Restrained: no glow, no motion. A pressed row darkens its surface; it does not scale.
        <View style={[{ ...rtlRow, gap: space.sm, alignItems: "center", paddingVertical: space.sm + 2, paddingHorizontal: space.md, borderRadius: corners.lg, borderCurve: "continuous",
          backgroundColor: pressed ? c.surfaceAlt : c.surface, borderWidth: featured ? 1.5 : 1, borderColor: featured ? c.gold : c.line }, shadow.card]}>
          <RewardThumb reward={r} featured={featured} soldOut={soldOut} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            {soldOut ? <OfferTag label="نفدت" tone="attention" accessibilityLabel="نفدت الكمية" />
              : !!badge && <RewardTag badge={badge} />}
            <Txt kind="small" tone={soldOut ? "soft" : "ink"} numberOfLines={2} style={{ fontFamily: "ArabicBold" }}>{rewardLabel(r.name, r.kind, hidden)}</Txt>
            <Txt kind="caption" tone="soft" numberOfLines={2} style={tabular}>
              <Txt kind="caption" tone={soldOut ? "soft" : "brand"} style={{ fontFamily: "ArabicBold" }}>{keepUnit(pointsCount(r.points))}</Txt>
              {"  ·  "}
              {/* One unbroken phrase («ينقصكِ 1,700 نقطة»): on a narrow row it moves under the cost whole, never split. */}
              <Txt kind="caption" tone={standing.tone}>{standing.text.replace(/ /g, "\u00A0")}</Txt>
            </Txt>
          </View>
          {club && (
            <Pressable accessibilityRole="button" accessibilityLabel={`${favourite ? "إزالة من" : "إضافة إلى"} المفضلة: ${rewardLabel(r.name, r.kind, hidden)}`}
              accessibilityState={{ selected: favourite, disabled: busy }} disabled={busy}
              hitSlop={4} style={{ width: 40, height: touch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill }} onPress={() => onFavourite(r)}>
              {({ pressed: heart }) => <MotionIcon icon={Heart} color={c.brand} fill={favourite ? c.brand : "none"} size={20} pressed={heart} />}
            </Pressable>
          )}
          <ChevronLeft size={18} color={c.inkSoft} aria-hidden />
        </View>
      )}
    </Pressable>
  );
});

/** «مكافآتي» in NatureCare Plus while it loads, shaped like what arrives: the points card, the section row, the filters
 * and the first rewards. */
/** «مكافآتي» while it loads. The rewards in the shape of the view she chose: the moving gallery (the default, and while
 * her choice is still read) or the rows, so the store never jumps from rows to the tall gallery when it arrives. */
export function ClubSkeleton({ layout = "cards" }: { layout?: RewardsLayout }) {
  const theme = useUITheme();
  const corners = useCorners();
  const offer = (key: number) => (
    <View key={key} style={{ ...rtlRow, gap: space.md, alignItems: "center", backgroundColor: theme.surface, borderRadius: corners.lg, borderWidth: 1,
      borderColor: theme.line, padding: space.md }}>
      <SkeletonBlock width={68} height={68} radius={radius.md} />
      <View style={{ flex: 1, gap: 8, alignItems: "flex-end" }}>
        <SkeletonBlock width={56} height={18} radius={999} />
        <SkeletonBlock width="80%" height={14} />
        <SkeletonBlock width="50%" height={12} />
      </View>
    </View>
  );
  return (
    <View accessible accessibilityLabel="جارٍ تحميل NatureCare Plus" style={{ gap: space.md }}>
      <View style={{ backgroundColor: theme.surface, borderRadius: corners.lg, borderWidth: 1, borderColor: theme.line, padding: space.lg, gap: space.md }}>
        <View style={{ ...rtlRow, gap: space.sm }}>
          <SkeletonBlock width={44} height={44} radius={corners.md} />
          {/* Widths relative to the column: at 320 px it is narrower than the bars, which then ran under the pill. */}
          <View style={{ flex: 1, gap: 6, alignItems: "flex-end" }}>
            <SkeletonBlock width="65%" height={12} />
            <SkeletonBlock width="80%" height={30} radius={radius.sm} />
          </View>
          <SkeletonBlock width={112} height={40} radius={999} />
        </View>
        <View style={{ ...rtlRow, gap: space.sm }}>
          <View style={{ flex: 1 }}><SkeletonBlock height={52} radius={corners.sm} /></View>
          <View style={{ flex: 1 }}><SkeletonBlock height={52} radius={corners.sm} /></View>
        </View>
      </View>
      <View style={{ ...rtlRow, justifyContent: "space-around", paddingVertical: space.sm }}>
        {[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} width={56} height={14} />)}
      </View>
      <View style={{ ...rtlRow, gap: space.sm }}>
        <SkeletonBlock width={64} height={40} radius={999} />
        <SkeletonBlock width={96} height={40} radius={999} />
        <SkeletonBlock width={84} height={40} radius={999} />
      </View>
      {layout === "list" ? [0, 1, 2].map(offer) : <GallerySkeleton testID="rewards-skeleton" bleed={space.lg} embedded />}
    </View>
  );
}

const recordIcons: Record<PointsRecord["kind"], LucideIcon> = {
  earned: ShoppingBag, redeemed: Gift, expired: Hourglass, reversed: Undo2, released: RotateCcw, adjusted: BadgePlus,
};

const HistoryRow = memo(function HistoryRow({ record, first, hidden, onClaim }: { record: PointsRecord; first: boolean; hidden: boolean; onClaim: (claim: string) => void }) {
  const c = usePalette();
  const tone = recordTone(record);
  const Icon = record.kind === "adjusted" && !record.gain ? BadgeMinus : recordIcons[record.kind];
  const tile = tone === "success" ? c.successSoft : tone === "danger" ? c.dangerSoft : c.surfaceAlt;
  const ink = tone === "success" ? c.success : tone === "danger" ? c.danger : c.inkSoft;
  const claim = record.claim;
  const body = (pressed = false) => (
    <View style={{ ...rtlRow, gap: space.md, alignItems: "flex-start", paddingVertical: space.md, opacity: pressed ? 0.72 : 1,
      borderTopWidth: first ? 0 : 1, borderTopColor: c.line }}>
      <View accessible={false} style={{ width: 36, height: 36, borderRadius: radius.sm, backgroundColor: tile, alignItems: "center", justifyContent: "center" }}>
        <Icon size={18} color={ink} strokeWidth={1.8} aria-hidden />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>{maskMoney(record.title, hidden)}</Txt>
        {!!record.detail && <Txt kind="caption" tone="soft" selectable={record.kind === "adjusted"}>{maskMoney(record.kind === "adjusted" ? `السبب: ${record.detail}` : record.detail, hidden)}</Txt>}
        <Txt kind="caption" tone="soft" numberOfLines={1} style={[tabular, { alignSelf: "flex-end", flexShrink: 0 }]}>{programmeTime(record.at)}</Txt>
      </View>
      <View style={{ alignItems: "flex-start", flexShrink: 0, minWidth: 48, gap: 0 }} accessible accessibilityLabel={recordAmountLabel(record)}>
        <Txt kind="body" tone={tone} style={[tabular, { fontFamily: "ArabicBold", textAlign: "left" }]}>{isolateLtr(`${record.gain ? "+" : "−"}${formatQty(record.points)}`)}</Txt>
        <Txt kind="caption" tone="soft" style={{ textAlign: "left" }}>{pointsUnit(record.points)}</Txt>
      </View>
      {/* The chevron slot is kept on every row so amounts line up whether or not a row opens a claim. */}
      <View style={{ width: 18, marginTop: 9 }}>{!!claim && <ChevronLeft size={18} color={c.inkSoft} aria-hidden />}</View>
    </View>
  );
  if (!claim) return body();
  return (
    <Pressable accessibilityRole="button" accessibilityHint="يفتح رحلة الجائزة" onPress={() => onClaim(claim)}>
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
});

export const HistoryDayGroup = memo(function HistoryDayGroup({ day, hidden = false, onClaim }: { day: PointsDay; hidden?: boolean; onClaim: (claim: string) => void }) {
  return (
    <View style={{ gap: space.xs }}>
      <Txt kind="caption" tone="soft" accessibilityRole="header" style={{ fontFamily: "ArabicBold", paddingHorizontal: space.xs }}>{day.label}</Txt>
      <Card style={{ paddingVertical: 0, gap: 0 }}>
        {day.records.map((record, index) => <HistoryRow key={record.id} record={record} first={index === 0} hidden={hidden} onClaim={onClaim} />)}
      </Card>
    </View>
  );
});
