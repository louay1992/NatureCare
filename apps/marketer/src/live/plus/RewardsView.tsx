// The two ways of showing the rewards store of «مكافآتي» (owner's brief, 6 December 2026, after the reference reel of a
// card carousel): the moving gallery of cards (the default) and the list of rows it replaced as the default. Both read
// the same filtered rewards (club.ts › clubRewards) in the same order, with the same standing (rewardGallery.ts), and
// open the same reward sheet. The choice is one per account (preferences.ts › rewardsLayout), set from the toggle under
// the filters or from «تفضيلات العرض». Switching keeps the search, the filter and the reward she was browsing.
//
// The gallery, as in the reel: the active reward's picture as a large backdrop fading into the store's surface; a
// vertical card in the middle with the picture, the name, the cost and her standing; the edges of the previous and the
// next reward. The card follows the finger one to one (PanResponder on the JS thread, Reanimated shared value on the UI
// thread), the outgoing card leans outwards by up to 3° while the incoming one straightens as it reaches the middle, and
// the two backdrops cross-fade on the drag's own progress, so she can stop halfway and turn back. On release it settles
// in 300 ms with an ease-out. In Arabic the next reward waits on the left: a drag to the right brings it. Reduced motion:
// no tilt, no scale, no parallax, and the settle is instant. «عرض المكافأة» stays under the gallery and opens the reward
// in the middle.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { GalleryHorizontalEnd, Gift, Heart, LayoutList } from "lucide-react-native";
import { OfferTag } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { useFeedback } from "../../design/Feedback";
import { EASE_IN_OUT, EASE_OUT, ReduceMotion, useReducedMotionSetting } from "../../design/motion";
import { keepUnit, pointsCount } from "../../design/format";
import { themedStyles, useCorners, usePalette, useTextScale, useThemeName } from "../../design/Theme";
import { isDark } from "../../design/palettes";
import { radius, shadow, space, touch } from "../../design/tokens";
import type { Reward } from "../programme";
import { rtlRow } from "../storefront/controls";
import { OfferCard, RewardTag, tabular } from "../storefront/ClubParts";
import { offerBadge, rewardLabel } from "../storefront/club";
import { rewardsLayouts, type RewardsLayout } from "../storefront/preferences";
import { cardPose, focusIndex, galleryCounter, galleryPosition, galleryTarget, galleryWindow, offerStanding, revealScroll, rewardsCount, rowInView, type RowPlace } from "./rewardGallery";

/** The settle of the gallery: ease-out in 300 ms (owner's brief). Instant with reduced motion. */
const SETTLE = { duration: 300, easing: EASE_OUT, reduceMotion: ReduceMotion.System } as const;
/** The page's side padding (Programme › page): the gallery bleeds over it to the screen's edges. */
const BLEED = space.lg;
/** The backdrop showing above the card, and the room under it for a leaning card. */
const ABOVE = 26, BELOW = 22;

type ViewProps = {
  offers: Reward[]; available: number; favourites: ReadonlySet<string>; club: boolean; busy: boolean; hidden: boolean;
  onReview: (reward: Reward) => void; onFavourite: (reward: Reward) => void;
};

// ─── The toggle under the filters ───────────────────────────────────────────────────────────────────────────────────

const toggleIcons = { cards: GalleryHorizontalEnd, list: LayoutList } as const;
const layoutKeys = Object.keys(rewardsLayouts) as RewardsLayout[];

/** «بطاقات» and «قائمة» side by side, with how many rewards the results hold. The chosen one fills; the pill slides
 * between them in 160 ms (a few-times-a-day choice), retargeting on a quick second tap. Each choice is as wide as its
 * label needs (large text never cuts «بطاقات»), and the count moves under the toggle when the line is too short. */
export function RewardsViewToggle({ value, count, onChange }: { value: RewardsLayout; count: number; onChange: (next: RewardsLayout) => void }) {
  const c = usePalette();
  const s = useStyles();
  const tick = useFeedback();
  const keys = layoutKeys;
  // Where each choice sits in the track (x from the track's left edge, width), measured: the pill travels between them.
  const [places, setPlaces] = useState<Partial<Record<RewardsLayout, { x: number; width: number }>>>({});
  const from = places[keys[0]], to = places[keys[1]];
  const at = useSharedValue(keys.indexOf(value));
  useEffect(() => { at.set(withTiming(keys.indexOf(value), { duration: 160, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System })); }, [value, at, keys]);
  const pill = useAnimatedStyle(() => {
    if (!from || !to) return { opacity: 0 };
    const t = at.get();
    return { opacity: 1, width: from.width + (to.width - from.width) * t, transform: [{ translateX: from.x + (to.x - from.x) * t }] };
  });
  return (
    <View style={[rtlRow, { justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", columnGap: space.sm, rowGap: space.xs }]}>
      <View accessibilityRole="radiogroup" accessibilityLabel="طريقة عرض الجوائز" testID="rewards-view-toggle" style={s.track}>
        <Animated.View pointerEvents="none" style={[s.pill, pill]} />
        {keys.map((key) => {
          const active = key === value;
          const Icon = toggleIcons[key];
          return (
            <Pressable key={key} accessibilityRole="radio" accessibilityLabel={rewardsLayouts[key]} accessibilityState={{ checked: active }} aria-checked={active}
              hitSlop={{ top: 4, bottom: 4 }} onPress={() => { if (!active) { tick(); onChange(key); } }}
              onLayout={(e) => {
                const { x, width } = e.nativeEvent.layout;
                setPlaces((prev) => (prev[key]?.x === x && prev[key]?.width === width ? prev : { ...prev, [key]: { x, width } }));
              }}
              style={({ pressed }) => [s.segment, pressed && { opacity: 0.8 }]}>
              <Icon size={16} color={active ? c.onBrand : c.brand} strokeWidth={2} aria-hidden />
              <Txt kind="small" tone={active ? "onBrand" : "brand"} style={{ fontFamily: "ArabicBold" }}>{rewardsLayouts[key]}</Txt>
            </Pressable>
          );
        })}
      </View>
      <Txt kind="caption" tone="soft" style={tabular} accessibilityLiveRegion="polite">{rewardsCount(count)}</Txt>
    </View>
  );
}

// ─── The list ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** The list of rows (the existing store row, OfferCard). Each row reports where it sits, so a switch to the cards
 * centres the reward she was looking at; `reveal` brings a row into view and rings it once, when she arrives from the
 * cards on that reward. */
export function RewardsList({ offers, available, favourites, club, busy, hidden, onReview, onFavourite, reveal, onRevealed, onRows }: ViewProps & {
  reveal?: string;
  /** The revealed row's place in the list (y, height): the screen scrolls it into view. */
  onRevealed?: (y: number, height: number) => void;
  onRows?: (rows: RowPlace[]) => void;
}) {
  const s = useStyles();
  const places = useRef(new Map<string, RowPlace>());
  // A row is brought into view once per arrival, never again on a later layout (a refresh) while she scrolls.
  const revealedFor = useRef<string>(undefined);
  const report = useCallback((id: string, e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    places.current.set(id, { id, y, height });
    onRows?.(offers.map((r) => places.current.get(r.id)).filter((row): row is RowPlace => !!row));
    if (id === reveal && revealedFor.current !== reveal) { revealedFor.current = reveal; onRevealed?.(y, height); }
  }, [offers, onRevealed, onRows, reveal]);
  return (
    <View style={s.list} testID="rewards-list">
      {offers.map((r) => (
        <View key={r.id} onLayout={(e) => report(r.id, e)}>
          <OfferCard reward={r} available={available} favourite={favourites.has(r.id)} club={club} busy={busy} hidden={hidden}
            onReview={onReview} onFavourite={onFavourite} />
          {r.id === reveal && <RevealRing />}
        </View>
      ))}
    </View>
  );
}

/** A brand ring that glows once around the row she arrived on (in 220 ms, held, then out in 600 ms). Reduced motion: it
 * shows and leaves without fading. */
function RevealRing() {
  const c = usePalette(), corners = useCorners();
  const glow = useSharedValue(0);
  useEffect(() => {
    glow.set(withSequence(
      withTiming(1, { duration: 220, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
      withTiming(1, { duration: 700 }),
      withTiming(0, { duration: 600, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }),
    ));
  }, [glow]);
  const style = useAnimatedStyle(() => ({ opacity: glow.get() }));
  return <Animated.View pointerEvents="none" accessible={false}
    style={[StyleSheet.absoluteFill, { borderRadius: corners.lg, borderCurve: "continuous", borderWidth: 2, borderColor: c.brand }, style]} />;
}

/** Runs a tap unless a drag ended a moment ago (the click the browser sends when the button goes up after a drag). */
function unlessJustDragged(draggedAt: { current: number }, act: () => void) {
  if (Date.now() - draggedAt.current > 250) act();
}

// ─── The gallery ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The moving gallery of reward cards. `focus`: the reward she was browsing (kept by the screen across views, sections
 * and the reward sheet); `onFocus` reports each reward the gallery settles on. */
export function RewardGallery({ offers, available, favourites, club, busy, hidden, onReview, onFavourite, focus, onFocus }: ViewProps & {
  focus?: string; onFocus: (id: string) => void;
}) {
  const c = usePalette();
  const s = useStyles();
  const tick = useFeedback();
  const reduced = useReducedMotionSetting();
  // At night the picture glows behind the cards at half strength, so the dark surface stays the 60%.
  const dark = isDark(useThemeName());
  const screen = useWindowDimensions();
  const textScale = useTextScale() * screen.fontScale;
  const count = offers.length;
  const ids = useMemo(() => offers.map((r) => r.id), [offers]);
  const index = Math.min(focusIndex(ids, focus), Math.max(0, count - 1));
  const [width, setWidth] = useState(0);
  // Card width as in the reel (about 62% of the screen), so the neighbours show a good edge on each side; on a short
  // screen (a phone on its side) no wider than the height allows, so the card and «عرض المكافأة» fit in one view.
  const cardWidth = Math.round(Math.max(160, Math.min(300, width * 0.62, screen.height * 0.45)));
  const step = cardWidth + space.md;
  const [cardHeight, setCardHeight] = useState(0);
  // A new width or text size measures the cards again (the tallest card sets the stage, so all cards are the same height).
  const measuredFor = `${width}:${textScale}`;
  const [measuredKey, setMeasuredKey] = useState(measuredFor);
  if (measuredKey !== measuredFor) { setMeasuredKey(measuredFor); setCardHeight(0); }
  const onCardHeight = useCallback((h: number) => setCardHeight((prev) => (h > prev + 0.5 ? Math.ceil(h) : prev)), []);

  const position = useSharedValue(index);
  // The index the gallery is at or settling to: a new `index` from outside (a filter, a search, a refresh) jumps there;
  // the one the gallery itself just reported is already where it is going. Shared values (not refs), as the drag's
  // handlers read them.
  const heading = useSharedValue(index), anchor = useSharedValue(index), origin = useSharedValue(0);
  useEffect(() => {
    if (heading.get() === index) return;
    heading.set(index);
    cancelAnimation(position);
    position.set(index);
  }, [index, heading, position]);

  const settleOn = useCallback((target: number) => {
    heading.set(target);
    position.set(withTiming(target, SETTLE));
    if (ids[target] && ids[target] !== ids[index]) { tick(); onFocus(ids[target]); }
  }, [heading, ids, index, onFocus, position, tick]);

  // The drag: claimed only when it is clearly sideways, so the page keeps its vertical scroll; once claimed it is kept
  // (and Android's scroll view may not take it back) until the finger lifts. Created once, so a render in the middle of
  // a drag (a picture arriving, a card measured) never restarts its gesture; it reads the live values from `live`.
  const live = useRef({ count, step, settleOn });
  // When the last drag ended. On the web the browser still sends a click when the button goes up over the card the drag
  // carried along, so a tap that comes right after a drag is that drag's end, never a tap.
  const draggedAt = useRef(0);
  useEffect(() => { live.current = { count, step, settleOn }; });
  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [drag] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => live.current.count > 0 && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
    onPanResponderGrant: () => {
      cancelAnimation(position);
      anchor.set(heading.get());
      origin.set((position.get() - heading.get()) * live.current.step);
    },
    onPanResponderMove: (_, g) => { position.set(galleryPosition(anchor.get(), origin.get() + g.dx, live.current.step, live.current.count)); },
    onPanResponderRelease: (_, g) => { draggedAt.current = Date.now(); live.current.settleOn(galleryTarget(anchor.get(), position.get(), g.vx, live.current.count)); },
    onPanResponderTerminate: () => { draggedAt.current = Date.now(); live.current.settleOn(galleryTarget(anchor.get(), position.get(), 0, live.current.count)); },
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
  }));

  if (!count) return null;
  const current = offers[index];
  const [from, to] = galleryWindow(index, count);
  const shown = offers.slice(from, to + 1);
  const name = rewardLabel(current.name, current.kind, hidden);
  const standing = offerStanding(current, available);
  const stageHeight = ABOVE + (cardHeight || cardWidth * 1.6) + BELOW;
  const go = (delta: number) => { const target = Math.min(count - 1, Math.max(0, index + delta)); if (target !== index) settleOn(target); };
  const tap = (act: () => void) => unlessJustDragged(draggedAt, act);
  const favourite = (r: Reward) => tap(() => onFavourite(r));
  return (
    <View style={{ gap: space.sm }} testID="rewards-gallery">
      <View style={[s.stage, { height: stageHeight }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} {...drag.panHandlers}>
        <View pointerEvents="none" accessible={false} style={[s.backdrop, { height: Math.round(stageHeight * 0.78), opacity: dark ? 0.5 : 1 }]}>
          {shown.map((r, k) => <Backdrop key={r.id} reward={r} index={from + k} count={count} position={position} reduced={reduced} />)}
          <LinearGradient pointerEvents="none" colors={[c.ivory, `${c.ivory}00`, `${c.ivory}00`, c.ivory]} locations={[0, 0.16, 0.42, 1]} style={StyleSheet.absoluteFill} />
        </View>
        {width > 0 && shown.map((r, k) => (
          <GalleryCard key={r.id} reward={r} index={from + k} active={from + k === index} count={count} position={position} reduced={reduced}
            width={cardWidth} left={(width - cardWidth) / 2} step={step} minHeight={cardHeight} onHeight={onCardHeight}
            available={available} favourite={favourites.has(r.id)} club={club} busy={busy} hidden={hidden}
            onOpen={() => tap(() => (from + k === index ? onReview(r) : go(from + k - index)))} onFavourite={favourite}
            onStep={go} />
        ))}
      </View>
      {count > 1 && <Txt kind="caption" tone="soft" style={[tabular, { textAlign: "center" }]} accessible={false} importantForAccessibility="no">{galleryCounter(index, count)}</Txt>}
      <View style={s.action}>
        <Button title="عرض المكافأة" testID="rewards-gallery-open" hint={`يفتح تفاصيل ${name}، ${keepUnit(standing.text)}`} onPress={() => onReview(current)} />
      </View>
    </View>
  );
}

/** One reward's picture in the backdrop. The lower of the two neighbours stays opaque and the upper one fades in with the
 * drag's progress, so the cross-fade never dims midway; with motion, the pictures drift a little against the cards. Blurred,
 * as in the reel: the picture sets the mood behind the card and never competes with it. */
const Backdrop = memo(function Backdrop({ reward, index, count, position, reduced }: { reward: Reward; index: number; count: number; position: SharedValue<number>; reduced: boolean }) {
  const c = usePalette();
  const style = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(count - 1, position.get()));
    const opacity = index <= p ? (index > p - 1 ? 1 : 0) : Math.max(0, Math.min(1, 1 - (index - p)));
    return { opacity, transform: [{ translateX: reduced ? 0 : -(index - p) * 28 }] };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { left: -32, right: -32 }, style]}>
      {reward.image_url
        ? <Image source={{ uri: reward.image_url }} contentFit="cover" blurRadius={22} cachePolicy="memory-disk" transition={0} recyclingKey={reward.image_url} style={StyleSheet.absoluteFill} />
        : <LinearGradient colors={[c.brandSoft, c.goldSoft]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />}
    </Animated.View>
  );
});

type CardProps = {
  reward: Reward; index: number; active: boolean; count: number; position: SharedValue<number>; reduced: boolean;
  width: number; left: number; step: number; minHeight: number; onHeight: (h: number) => void;
  available: number; favourite: boolean; club: boolean; busy: boolean; hidden: boolean;
  onOpen: () => void; onFavourite: (reward: Reward) => void; onStep: (delta: number) => void;
};

/** A vertical reward card: the picture, the tag, the name, the cost and her standing; the favourite heart on the picture.
 * Only the card in the middle is read by a screen reader: it opens the reward, says where she is («الجائزة 2 من 5») and
 * carries the next and previous reward as actions (TalkBack's scroll forward and back); the cards at the edges are only
 * there for the eye and the finger. */
const GalleryCard = memo(function GalleryCard({ reward: r, index, active, count, position, reduced, width, left, step, minHeight, onHeight,
  available, favourite, club, busy, hidden, onOpen, onFavourite, onStep }: CardProps) {
  const c = usePalette(), corners = useCorners();
  const s = useStyles();
  const badge = offerBadge(r);
  const soldOut = r.quantity <= 0;
  const featured = badge === "featured" && !soldOut;
  const standing = offerStanding(r, available);
  const name = rewardLabel(r.name, r.kind, hidden);
  const picture = width - space.md * 2;
  const pose = useAnimatedStyle(() => {
    const d = index - position.get();
    const p = cardPose(d, reduced);
    // Later rewards wait on the left (rtlRow): the card moves left as its distance grows.
    return { opacity: p.fade, transform: [{ translateX: -d * step }, { translateY: p.lift }, { rotate: `${p.rotate}deg` }, { scale: p.scale }] };
  });
  return (
    <Animated.View style={[s.cardSlot, { width, left, top: ABOVE }, pose]}
      accessibilityElementsHidden={!active} importantForAccessibility={active ? "auto" : "no-hide-descendants"} aria-hidden={!active}>
      <Pressable onPress={onOpen} onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
        accessibilityRole="button"
        accessibilityLabel={`${name}، ${pointsCount(r.points)}، ${standing.text}${count > 1 ? `، الجائزة ${galleryCounter(index, count)}` : ""}`}
        accessibilityHint={count > 1 ? "يفتح تفاصيل المكافأة. الجائزة التالية والسابقة في إجراءات البطاقة" : "يفتح تفاصيل المكافأة"}
        accessibilityActions={count > 1 ? [{ name: "increment", label: "الجائزة التالية" }, { name: "decrement", label: "الجائزة السابقة" }, { name: "activate" }] : [{ name: "activate" }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "increment") onStep(1);
          else if (e.nativeEvent.actionName === "decrement") onStep(-1);
          else onOpen();
        }}
        testID={active ? "rewards-gallery-card" : undefined}>
        {({ pressed }) => (
          <View style={[s.card, { minHeight, borderRadius: corners.lg, borderColor: featured ? c.gold : c.line, borderWidth: featured ? 1.5 : 1 },
            pressed && active && { backgroundColor: c.surfaceAlt }]}>
            <View pointerEvents="none" style={[s.picture, { width: picture, height: picture, borderRadius: corners.md, backgroundColor: featured ? c.goldSoft : c.surfaceAlt, opacity: soldOut ? 0.5 : 1 }]}>
              {r.image_url
                ? <Image source={{ uri: r.image_url }} contentFit="contain" cachePolicy="memory-disk" transition={0} recyclingKey={r.image_url} accessible={false} style={StyleSheet.absoluteFill} />
                : <Gift color={featured ? c.goldInk : c.brand} size={56} strokeWidth={1.4} aria-hidden />}
            </View>
            <View style={s.cardText}>
              {soldOut ? <OfferTag label="نفدت" tone="attention" accessibilityLabel="نفدت الكمية" /> : !!badge && <RewardTag badge={badge} />}
              <Txt kind="body" tone={soldOut ? "soft" : "ink"} numberOfLines={2} style={s.centred}>{name}</Txt>
              <Txt kind="body" tone={soldOut ? "soft" : "brand"} style={[tabular, s.centred]}>{keepUnit(pointsCount(r.points))}</Txt>
              <Txt kind="caption" tone={standing.tone} numberOfLines={2} style={[tabular, s.centredPlain]}>{keepUnit(standing.text)}</Txt>
            </View>
          </View>
        )}
      </Pressable>
      {club && (
        <Pressable accessibilityRole="button" accessibilityLabel={`${favourite ? "إزالة من" : "إضافة إلى"} المفضلة: ${name}`}
          accessibilityState={{ selected: favourite, disabled: busy }} disabled={busy} hitSlop={4}
          onPress={() => onFavourite(r)} style={({ pressed }) => [s.heart, pressed && { transform: [{ scale: 0.94 }] }]}>
          {({ pressed }) => <MotionIcon icon={Heart} color={c.brand} fill={favourite ? c.brand : "none"} size={20} pressed={pressed} />}
        </Pressable>
      )}
    </Animated.View>
  );
});

// ─── The store's results in the chosen view ────────────────────────────────────────────────────────────────────────

/** The results under the filters: the toggle, then the gallery or the list. Keeps the reward she was browsing when she
 * switches: from the list, the row she was looking at is centred in the gallery; from the gallery, the list scrolls to
 * that reward's row and rings it once. */
export function RewardsResults(p: ViewProps & {
  layout: RewardsLayout; onLayoutChange: (next: RewardsLayout) => void;
  focus?: string; onFocus: (id: string | undefined) => void;
  /** The visible part of the page, in the coordinates of the section that holds the store. */
  viewport: () => { top: number; height: number };
  /** Scrolls the page so that a part of the section (y, height) is in view. */
  reveal: (y: number, height: number) => void;
}) {
  const { layout, onLayoutChange, focus, onFocus, viewport, reveal } = p;
  const [listY, setListY] = useState(0);
  const rows = useRef<RowPlace[]>([]);
  const [arrived, setArrived] = useState<string>();
  // The ring is shown once; the row stops being «the one she arrived on» after it.
  useEffect(() => {
    if (!arrived) return;
    const timer = setTimeout(() => setArrived(undefined), 1700);
    return () => clearTimeout(timer);
  }, [arrived]);
  function change(next: RewardsLayout) {
    if (next === "cards") {
      const view = viewport();
      const seen = rowInView(rows.current, view.top - listY, view.height);
      if (seen) onFocus(seen);
      setArrived(undefined);
    } else {
      setArrived(focus && p.offers.some((r) => r.id === focus) && focusIndex(p.offers.map((r) => r.id), focus) > 0 ? focus : undefined);
    }
    onLayoutChange(next);
  }
  const revealed = useCallback((y: number, height: number) => {
    const view = viewport();
    const target = revealScroll(listY + y, height, view.top, view.height, space.xl);
    if (target != null) reveal(target, height);
  }, [listY, reveal, viewport]);
  return (
    <>
      <RewardsViewToggle value={layout} count={p.offers.length} onChange={change} />
      <View onLayout={(e) => setListY(e.nativeEvent.layout.y)}>
        {layout === "cards"
          ? <RewardGallery {...p} focus={focus} onFocus={onFocus} />
          : <RewardsList {...p} reveal={arrived} onRevealed={revealed} onRows={(next) => { rows.current = next; }}
            onReview={(r) => { onFocus(r.id); p.onReview(r); }} />}
      </View>
    </>
  );
}

const useStyles = themedStyles((c) => StyleSheet.create({
  track: { ...rtlRow, padding: 4, borderRadius: radius.pill, backgroundColor: c.brandSoft },
  pill: { position: "absolute", top: 4, bottom: 4, left: 0, borderRadius: radius.pill, borderCurve: "continuous", backgroundColor: c.brand },
  segment: { ...rtlRow, gap: 6, justifyContent: "center", minHeight: 40, minWidth: 96, paddingHorizontal: space.md, borderRadius: radius.pill },
  list: { gap: space.sm },
  stage: { marginHorizontal: -BLEED, overflow: "hidden", userSelect: "none" },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0 },
  cardSlot: { position: "absolute" },
  card: { backgroundColor: c.surface, borderCurve: "continuous", padding: space.md, gap: space.sm, alignItems: "center", ...shadow.card },
  picture: { overflow: "hidden", borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
  cardText: { alignSelf: "stretch", alignItems: "center", gap: 2 },
  centred: { textAlign: "center", fontFamily: "ArabicBold" },
  centredPlain: { textAlign: "center" },
  heart: { position: "absolute", top: space.md + 6, left: space.md + 6, width: 40, height: 40, borderRadius: radius.pill, alignItems: "center", justifyContent: "center",
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.line },
  action: { alignItems: "center", minHeight: touch },
}));
