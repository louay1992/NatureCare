// The two ways of showing the rewards store of «مكافآتي» (owner's brief, 6 December 2026, after the reference reel of a
// card carousel): the moving gallery of cards (the default) and the list of rows it replaced as the default. Both read
// the same filtered rewards (club.ts › clubRewards) in the same order, with the same standing (rewardGallery.ts), and
// open the same reward sheet. The choice is one per account (preferences.ts › rewardsLayout), set from the toggle under
// the filters or from «تفضيلات العرض». Switching keeps the search, the filter and the reward she was browsing.
//
// The gallery, as in the reel: the active reward's picture as a large backdrop fading into the store's surface; a
// vertical card in the middle with the picture, the name, the cost and her standing; the edges of the previous and the
// next reward. The card follows the finger one to one (PanResponder on the JS thread, Reanimated shared value on the UI
// thread), the outgoing card leans outwards by up to 3° while the incoming one straightens as it reaches the middle (the
// waiting neighbours lean, as the brief has the next card «straighten as it reaches the centre»), and the backdrop fades
// through the store's surface on the drag's own progress, so she can stop halfway and turn back. On release it settles in
// 300 ms with an ease-out. In Arabic the next reward waits on the left: a drag to the right brings it. Reduced motion: no
// tilt, no scale, no parallax; the cards only slide, with her finger and in a short 200 ms settle. «عرض المكافأة» stays
// under the gallery and opens the reward in the middle.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { cancelAnimation, FadeIn, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { CircleCheck, GalleryHorizontalEnd, Gift, Heart, Hourglass, LayoutList, PackageX } from "lucide-react-native";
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
import { cardPose, focusIndex, galleryCounter, galleryPosition, galleryTarget, galleryWindow, offerStanding, revealDelta, rewardsCount, type Standing } from "./rewardGallery";

/** The settle of the gallery: ease-out in 300 ms (owner's brief). With reduced motion a short slide, never a jump: the
 * card is the content her own finger moved, and it has no tilt, scale or parallax left. */
const SETTLE = { duration: 300, easing: EASE_OUT, reduceMotion: ReduceMotion.Never } as const;
const SETTLE_REDUCED = { duration: 200, easing: EASE_OUT, reduceMotion: ReduceMotion.Never } as const;
/** The page's side padding (Programme › page): the gallery bleeds over it to the screen's edges. */
const BLEED = space.lg;
/** The backdrop showing above the card, and the room under it for a leaning card. */
const ABOVE = 40, BELOW = 22;

/** A row's native view, measured on the screen when she switches views. */
type RowNode = React.ComponentRef<typeof View>;

type ViewProps = {
  offers: Reward[]; available: number; favourites: ReadonlySet<string>; club: boolean; busy: boolean; hidden: boolean;
  onReview: (reward: Reward) => void; onFavourite: (reward: Reward) => void;
};

// ─── The toggle under the filters ───────────────────────────────────────────────────────────────────────────────────

const toggleIcons = { cards: GalleryHorizontalEnd, list: LayoutList } as const;
const layoutKeys = Object.keys(rewardsLayouts) as RewardsLayout[];

/** «بطاقات» and «قائمة» side by side, with how many rewards the results hold. The chosen one sits on a light pill (the
 * solid brand stays with the chosen filter and «عرض المكافأة», the 10% of the screen), readable at every moment while the
 * pill slides between them in 160 ms (a few-times-a-day choice), retargeting on a quick second tap. Each choice is as
 * wide as its label needs (large text never cuts «بطاقات»), and the count moves under the toggle when the line is too
 * short. */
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
              <Icon size={16} color={active ? c.brand : c.inkSoft} strokeWidth={2} aria-hidden />
              <Txt kind="small" tone={active ? "brand" : "soft"} style={{ fontFamily: "ArabicBold" }}>{rewardsLayouts[key]}</Txt>
            </Pressable>
          );
        })}
      </View>
      <Txt kind="caption" tone="soft" style={tabular} accessibilityLiveRegion="polite">{rewardsCount(count)}</Txt>
    </View>
  );
}

// ─── The list ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** The list of rows (the existing store row, OfferCard). Each row registers its view in `rows`; `reveal` names the row
 * she arrives on from the cards: it rings once, and `onRevealed` is told when it is laid out, to bring it into view. */
export function RewardsList({ offers, available, favourites, club, busy, hidden, onReview, onFavourite, reveal, onRevealed, rows }: ViewProps & {
  reveal?: string;
  onRevealed?: (id: string) => void;
  rows?: React.RefObject<Map<string, RowNode>>;
}) {
  const s = useStyles();
  // A row is brought into view once per arrival, never again on a later layout (a refresh) while she scrolls.
  const revealedFor = useRef<string>(undefined);
  return (
    <View style={s.list} testID="rewards-list">
      {offers.map((r) => (
        <View key={r.id}
          ref={(node) => { if (!rows) return; if (node) rows.current.set(r.id, node); else rows.current.delete(r.id); }}
          onLayout={() => { if (r.id === reveal && revealedFor.current !== reveal) { revealedFor.current = reveal; onRevealed?.(reveal); } }}>
          <OfferCard reward={r} available={available} favourite={favourites.has(r.id)} club={club} busy={busy} hidden={hidden}
            onReview={onReview} onFavourite={onFavourite} />
          {r.id === reveal && <RevealRing />}
        </View>
      ))}
    </View>
  );
}

/** A brand ring that glows once around the row she arrived on (in 220 ms, held, then out in 600 ms). Reduced motion: it
 * shows at once and leaves with the row's arrival (RewardsResults › arrived), without fading. */
function RevealRing() {
  const c = usePalette(), corners = useCorners();
  const reduced = useReducedMotionSetting();
  const glow = useSharedValue(0);
  useEffect(() => {
    if (reduced) { glow.set(1); return; }
    glow.set(withSequence(
      withTiming(1, { duration: 220, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
      withTiming(1, { duration: 700 }),
      withTiming(0, { duration: 600, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }),
    ));
  }, [glow, reduced]);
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
  // screen (a phone on its side) no wider than the height allows, so the card and «عرض المكافأة» fit in one view. On a
  // wide screen the gap grows so the neighbours still show only an edge (about a fifth of a card), never most of one.
  const cardWidth = Math.round(Math.max(160, Math.min(460, width * 0.62, screen.height * 0.45)));
  const step = cardWidth + Math.max(space.md, Math.round((width - cardWidth) / 2 - cardWidth * 0.22));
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

  // The reward it settled on is reported when the settle ends, so the screen's work (the counter, the button, the cards
  // drawn around the new middle) never lands on the settle's first frames. A drag that catches it midway reports later.
  const report = useCallback((target: number) => {
    if (ids[target] && ids[target] !== ids[index]) onFocus(ids[target]);
  }, [ids, index, onFocus]);
  const settleOn = useCallback((target: number) => {
    heading.set(target);
    if (ids[target] && ids[target] !== ids[index]) tick();
    position.set(withTiming(target, reduced ? SETTLE_REDUCED : SETTLE, (finished) => { if (finished) scheduleOnRN(report, target); }));
  }, [heading, ids, index, position, reduced, report, tick]);

  // New results (a filter, a search): their pictures are fetched ahead, and the stage fades in over 180 ms instead of
  // showing empty cards for a frame.
  const idsKey = ids.join(",");
  const appear = useSharedValue(1);
  const shownKey = useRef(idsKey);
  useEffect(() => {
    const urls = offers.map((r) => r.image_url).filter((u): u is string => !!u);
    if (urls.length) Image.prefetch(urls, "memory-disk").catch(() => {});
    if (shownKey.current === idsKey) return;
    shownKey.current = idsKey;
    appear.set(withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: 180, easing: EASE_OUT, reduceMotion: ReduceMotion.System })));
  }, [appear, idsKey, offers]);
  const stageIn = useAnimatedStyle(() => ({ opacity: appear.get() }));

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
    // Sideways means within about 27° of horizontal: a slanted scroll of the page stays the page's.
    onMoveShouldSetPanResponder: (_, g) => live.current.count > 0 && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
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
      <Animated.View style={[s.stage, { height: stageHeight }, stageIn]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} {...drag.panHandlers}>
        <View pointerEvents="none" accessible={false} style={[s.backdrop, { height: Math.round(stageHeight * 0.86), opacity: dark ? 0.5 : 1 }]}>
          {shown.map((r, k) => <Backdrop key={r.id} reward={r} index={from + k} position={position} reduced={reduced} />)}
          <LinearGradient pointerEvents="none" colors={[c.ivory, `${c.ivory}00`, `${c.ivory}00`, c.ivory]} locations={[0, 0.08, 0.5, 1]} style={StyleSheet.absoluteFill} />
        </View>
        {width > 0 && shown.map((r, k) => (
          <GalleryCard key={r.id} reward={r} index={from + k} active={from + k === index} count={count} position={position} reduced={reduced}
            width={cardWidth} left={(width - cardWidth) / 2} step={step} minHeight={cardHeight} onHeight={onCardHeight}
            available={available} favourite={favourites.has(r.id)} club={club} busy={busy} hidden={hidden}
            onOpen={() => tap(() => (from + k === index ? onReview(r) : go(from + k - index)))} onFavourite={favourite}
            onStep={go} />
        ))}
      </Animated.View>
      {count > 1 && <Txt kind="caption" tone="soft" style={[tabular, { textAlign: "center" }]} accessible={false} importantForAccessibility="no">{galleryCounter(index, count)}</Txt>}
      <View style={s.action}>
        <Button title="عرض المكافأة" testID="rewards-gallery-open" hint={`يفتح تفاصيل ${name}، ${keepUnit(standing.text)}`} onPress={() => onReview(current)} />
      </View>
    </View>
  );
}

/** One reward's picture in the backdrop. The pictures fade through the store's surface with the drag's progress: the
 * leaving one fades out as the coming one fades in, both faint at the halfway point, so two pictures never mix into a
 * muddy grey; with motion, they drift a little against the cards. Blurred, as in the reel: the picture sets the mood
 * behind the card and never competes with it. */
const Backdrop = memo(function Backdrop({ reward, index, position, reduced }: { reward: Reward; index: number; position: SharedValue<number>; reduced: boolean }) {
  const c = usePalette();
  const style = useAnimatedStyle(() => {
    const d = index - position.get();
    // 1 in the middle, 0 a reward away; the picture shows only over the nearer two thirds of the way.
    const near = 1 - Math.min(1, Math.abs(d));
    const opacity = Math.max(0, Math.min(1, (near - 0.35) / 0.65));
    return { opacity, transform: [{ translateX: reduced ? 0 : -d * 28 }] };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { left: -32, right: -32 }, style]}>
      {reward.image_url
        ? <Image source={{ uri: reward.image_url }} contentFit="cover" blurRadius={22} cachePolicy="memory-disk" transition={150} recyclingKey={reward.image_url} style={StyleSheet.absoluteFill} />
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
      <Pressable onPress={onOpen} onLayout={(e) => onHeight(e.nativeEvent.layout.height)} unstable_pressDelay={90}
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
                ? <Image source={{ uri: r.image_url }} contentFit="contain" cachePolicy="memory-disk" transition={150} recyclingKey={r.image_url} accessible={false} style={StyleSheet.absoluteFill} />
                : <Gift color={featured ? c.goldInk : c.brand} size={56} strokeWidth={1.4} aria-hidden />}
            </View>
            {/* The name (and its tag) at the top; the cost and her standing pinned to the bottom, so a short name never
                leaves an empty band under the standing of a card as tall as the tallest one. */}
            <View style={s.cardText}>
              <View style={s.cardGroup}>
                {!soldOut && !!badge && <RewardTag badge={badge} />}
                <Txt kind="body" tone={soldOut ? "soft" : "ink"} numberOfLines={2} style={s.centred}>{name}</Txt>
              </View>
              <View style={s.cardGroup}>
                <Txt kind="heading" tone={soldOut ? "soft" : "brand"} style={[tabular, s.centred]}>{keepUnit(pointsCount(r.points))}</Txt>
                <StandingChip standing={standing} soldOut={soldOut} />
              </View>
            </View>
          </View>
        )}
      </Pressable>
      {/* The heart answers on the card in the middle only: a tap on a neighbour's edge brings that reward forward. */}
      {club && (
        <Pressable accessibilityRole="button" accessibilityLabel={`${favourite ? "إزالة من" : "إضافة إلى"} المفضلة: ${name}`}
          pointerEvents={active ? "auto" : "none"}
          accessibilityState={{ selected: favourite, disabled: busy }} disabled={busy} hitSlop={4}
          onPress={() => onFavourite(r)} style={({ pressed }) => [s.heart, pressed && { transform: [{ scale: 0.94 }] }]}>
          {({ pressed }) => <MotionIcon icon={Heart} color={c.brand} fill={favourite ? c.brand : "none"} size={20} pressed={pressed} />}
        </Pressable>
      )}
    </Animated.View>
  );
});

const standingIcons = { success: CircleCheck, soft: Hourglass, warning: Hourglass } as const;

/** Her standing with the reward as a chip, the decision line of the card: green when her balance covers it, amber for what
 * is missing (as in the reward sheet) and for a short stock, with the out-of-stock box when it is gone. */
function StandingChip({ standing, soldOut }: { standing: Standing; soldOut: boolean }) {
  const c = usePalette();
  const good = standing.tone === "success";
  const Icon = soldOut ? PackageX : standingIcons[standing.tone];
  const ink = good ? c.success : c.warning;
  return (
    // Rounded as the reward sheet's «ينقصكِ» row (12), not a pill: with large text on a narrow card it wraps to two lines.
    <View style={[rtlRow, { gap: 6, alignSelf: "center", maxWidth: "100%", paddingHorizontal: space.sm + 2, paddingVertical: 3, borderRadius: 12,
      borderCurve: "continuous", backgroundColor: good ? c.successSoft : c.warningSoft }]}>
      <Icon size={14} color={ink} strokeWidth={2} aria-hidden />
      <Txt kind="caption" tone={good ? "success" : "warning"} numberOfLines={2} style={[tabular, { flexShrink: 1, textAlign: "center", fontFamily: "ArabicBold" }]}>
        {keepUnit(standing.text)}
      </Txt>
    </View>
  );
}

// ─── The store's results in the chosen view ────────────────────────────────────────────────────────────────────────

/** The results under the filters: the toggle, then the gallery or the list. Keeps the reward she was browsing when she
 * switches: back to the gallery, on the reward she was on; from the gallery, the list shows that
 * reward's row (scrolling only if it is not already in full view) and rings it once. The row and the page are measured
 * on the screen, so the page's own layout above the store never enters the sum. The new view fades in over 180 ms. */
export function RewardsResults(p: ViewProps & {
  layout: RewardsLayout; onLayoutChange: (next: RewardsLayout) => void;
  focus?: string; onFocus: (id: string | undefined) => void;
  /** The part of the page she sees, measured on the screen (above the bottom bar). */
  viewport: (done: (view: { top: number; height: number }) => void) => void;
  /** Scrolls the page by an amount (positive: down). */
  scrollBy: (dy: number) => void;
}) {
  const { layout, onLayoutChange, focus, onFocus, viewport, scrollBy } = p;
  const rows = useRef(new Map<string, RowNode>());
  const [arrived, setArrived] = useState<string>();
  // The ring is shown once; the row stops being «the one she arrived on» after it.
  useEffect(() => {
    if (!arrived) return;
    const timer = setTimeout(() => setArrived(undefined), 1700);
    return () => clearTimeout(timer);
  }, [arrived]);
  function change(next: RewardsLayout) {
    if (next === "list") {
      setArrived(focus && p.offers.some((r) => r.id === focus) && focusIndex(p.offers.map((r) => r.id), focus) > 0 ? focus : undefined);
      onLayoutChange(next);
      return;
    }
    // To the cards: the gallery opens on the reward she was on (opened from a row, or the one she arrived on). The toggle
    // sits above the list, so the rows on screen when she reaches it are always its first ones: they say nothing.
    setArrived(undefined);
    onLayoutChange("cards");
  }
  const revealed = useCallback((id: string) => {
    const node = rows.current.get(id);
    if (!node) return;
    viewport((view) => node.measureInWindow((_x, y, _w, height) => {
      const dy = revealDelta(y, height, view.top, view.height, space.xl);
      if (dy != null) scrollBy(dy);
    }));
  }, [scrollBy, viewport]);
  return (
    <>
      <RewardsViewToggle value={layout} count={p.offers.length} onChange={change} />
      <Animated.View key={layout} entering={FadeIn.duration(180).easing(EASE_OUT).reduceMotion(ReduceMotion.System)}>
        {layout === "cards"
          ? <RewardGallery {...p} focus={focus} onFocus={onFocus} />
          : <RewardsList {...p} reveal={arrived} onRevealed={revealed} rows={rows}
            onReview={(r) => { onFocus(r.id); p.onReview(r); }} />}
      </Animated.View>
    </>
  );
}

const useStyles = themedStyles((c) => StyleSheet.create({
  track: { ...rtlRow, padding: 4, borderRadius: radius.pill, backgroundColor: c.brandSoft },
  pill: { position: "absolute", top: 4, bottom: 4, left: 0, borderRadius: radius.pill, borderCurve: "continuous", backgroundColor: c.surface, ...shadow.card },
  segment: { ...rtlRow, gap: 6, justifyContent: "center", minHeight: 40, minWidth: 96, paddingHorizontal: space.md, borderRadius: radius.pill },
  list: { gap: space.sm },
  stage: { marginHorizontal: -BLEED, overflow: "hidden", userSelect: "none" },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0 },
  cardSlot: { position: "absolute" },
  card: { backgroundColor: c.surface, borderCurve: "continuous", padding: space.md, gap: space.sm, alignItems: "center", ...shadow.card },
  picture: { overflow: "hidden", borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
  cardText: { flex: 1, alignSelf: "stretch", justifyContent: "space-between", gap: space.sm },
  cardGroup: { alignItems: "center", gap: 4 },
  centred: { textAlign: "center", fontFamily: "ArabicBold" },
  heart: { position: "absolute", top: space.md + 6, left: space.md + 6, width: 40, height: 40, borderRadius: radius.pill, alignItems: "center", justifyContent: "center",
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.line },
  action: { alignItems: "center", minHeight: touch },
}));
