// The moving gallery of cards and its «بطاقات / قائمة» toggle (owner's brief, 6 December 2026, after a reference reel of
// a card carousel). First built for the rewards store of «مكافآتي», then shared with «استثماري المختار» and «الفرص
// الجماعية» so the three read and move the same. The app draws each card's content, its picture in the backdrop and the
// action under the counter; the gallery owns the stage, the drag, the settle, the card frame and what a screen reader
// hears.
//
// As in the reel: the middle item's picture as a large backdrop fading into the page; a vertical card in the middle; the
// edges of the previous and the next item. The card follows the finger one to one (PanResponder on the JS thread, a
// Reanimated shared value on the UI thread), the outgoing card leans outwards by up to 3° while the incoming one
// straightens as it reaches the middle, and the backdrop fades through the page on the drag's own progress, so she can
// stop halfway and turn back. On release it settles in 300 ms with an ease-out. In Arabic the next item waits on the
// left: a drag to the right brings it. Reduced motion: no tilt, no scale, no parallax; the cards only slide, with her
// finger and in a short 200 ms settle.
//
// Needs react-native-reanimated and react-native-worklets (both apps have them); imported from its own path
// (`@naturecare/ui/src/CardGallery`), like SwipeConfirm, so the kit's index keeps to core Animated.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { swipeSurface } from "./webTouch";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import { useReduceMotion, useUITheme } from "./theme";
import { rtlRow, T } from "./internal";
import { kitShadow } from "./shadow";
import { landTiming } from "./landTiming";
import { cardPose, focusIndex, galleryCounter, galleryPosition, galleryTarget, galleryWindow } from "./gallery";
import { GradientFill } from "./GradientFill";
import { PageDots } from "./PageDots";
import { EASE_IN_OUT, EASE_OUT } from "./curves";

/** The settle: ease-out in 300 ms (owner's brief). With reduced motion a short slide, never a jump: the card is the
 * content her own finger moved, and it has no tilt, scale or parallax left. */
const SETTLE = { duration: 300, easing: EASE_OUT, reduceMotion: ReduceMotion.Never } as const;
const SETTLE_REDUCED = { duration: 200, easing: EASE_OUT, reduceMotion: ReduceMotion.Never } as const;
/** The backdrop showing above the card, and the room under it for a leaning card. */
const DEFAULT_INSETS = { top: 40, bottom: 22 };
const PAD = 12, GAP = 8;
const cardShadow = { boxShadow: kitShadow.card } as const;
const tabular = { fontVariant: ["tabular-nums" as const] };

/** Runs a tap unless a drag ended a moment ago (the click the browser sends when the button goes up after a drag). */
function unlessJustDragged(draggedAt: { current: number }, act: () => void) {
  if (Date.now() - draggedAt.current > 250) act();
}

export type GalleryCardState = {
  /** The card in the middle (the one a tap opens and a screen reader reads). */
  active: boolean;
  pressed: boolean;
  /** The width inside the card's padding: a square picture is this wide. */
  inner: number;
};

export type CardGalleryProps<T> = {
  items: readonly T[];
  keyOf: (item: T) => string;
  /** The item she was browsing, kept by the screen across views, filters and sheets. */
  focus?: string;
  /** Each item the gallery settles on (after the settle, never on its first frames). */
  onFocus: (key: string) => void;
  /** The card's content; the gallery draws the card itself (surface, corners, edge, shadow, padding). */
  renderCard: (item: T, state: GalleryCardState) => ReactNode;
  /** Over the card's top corner (a favourite heart). `guard` runs a tap unless a drag just ended. */
  renderOverlay?: (item: T, active: boolean, guard: (act: () => void) => void) => ReactNode;
  /** The item's picture in the backdrop, filling it (the app blurs it), or null when it has none. */
  renderBackdrop: (item: T) => ReactNode | null;
  /** Under the pictures, drawn once and still: what the backdrop shows for an item without a picture. Items without one
   * all share it, so it never fades with the drag (on Android, several wide layers fading together froze the emulator's
   * renderer in CI; one still layer did not). */
  backdropFallback: ReactNode;
  /** A featured item may wear a gold edge. */
  edgeOf?: (item: T) => { color: string; width: number } | undefined;
  /** What a screen reader says for the middle card; `place` is «2 من 5», or null for a lone item. */
  labelOf: (item: T, place: string | null) => string;
  /** What a tap on the middle card does, alone («يفتح تفاصيل المكافأة») and among others (adding where the neighbours
   * are: «… الجائزة التالية والسابقة في إجراءات البطاقة»). */
  hint: { one: string; many: string };
  /** The neighbours as the card's actions (TalkBack's scroll forward and back): «الجائزة التالية»، «الجائزة السابقة». */
  steps: { next: string; previous: string };
  onOpen: (item: T) => void;
  /** Under the counter, for the item in the middle: its primary action. */
  footer: (item: T) => ReactNode;
  /** The page colour the backdrop fades into at its top and bottom. */
  page: string;
  /** A half-strength backdrop (a dark theme), so the dark surface stays the 60%. */
  dim?: boolean;
  /** The page's side padding: the stage bleeds over it to the screen's edges. */
  bleed: number;
  /** Fraction of the stage occupied by a card, before the screen-height cap. */
  cardShare?: number;
  /** Vertical room for the backdrop and for the cards as they lean. */
  stageInsets?: { top: number; bottom: number };
  /** The app's own reduced-motion setting; the kit's (the system's) when omitted. */
  reduced?: boolean;
  /** Called with the items whenever they change, so the app fetches their pictures ahead. */
  prefetch?: (items: readonly T[]) => void;
  /** Feedback as another item takes the middle (the app's tick). */
  onStep?: () => void;
  /** Page dots in place of the counter (reference 2.50 «Dots»): the item in the middle stretches into a bar that
   *  follows the drag, a tap on a dot moves there, and past seven items a window of dots with «3 من 12». The function
   *  says what a screen reader reads for each dot; `place` is «3 من 7». */
  dots?: (item: T, place: string) => string;
  /** Changes after a detail sheet closes to restore focus to the selected card. */
  restoreFocus?: number;
  /** Controls above the cards, including a button alternative to dragging. */
  toolbar?: (state: { position: string | null; previous?: () => void; next?: () => void }) => ReactNode;
  /** The gallery's testID; the middle card is `${testID}-card`. */
  testID: string;
};

export function CardGallery<T>({ items, keyOf, focus, onFocus, renderCard, renderOverlay, renderBackdrop, backdropFallback, edgeOf, labelOf, hint, steps, onOpen, footer,
  page, dim = false, bleed, cardShare = 0.62, stageInsets = DEFAULT_INSETS, reduced: reducedProp, prefetch, onStep, dots, toolbar, restoreFocus, testID }: CardGalleryProps<T>) {
  const theme = useUITheme();
  const kitReduced = useReduceMotion();
  const reduced = reducedProp ?? kitReduced;
  const screen = useWindowDimensions();
  const textScale = (theme.textScale ?? 1) * screen.fontScale;
  const count = items.length;
  const ids = useMemo(() => items.map(keyOf), [items, keyOf]);
  const index = Math.min(focusIndex(ids, focus), Math.max(0, count - 1));
  const [width, setWidth] = useState(0);
  // Card width as in the reel (about 62% of the screen), so the neighbours show a good edge on each side; on a short
  // screen (a phone on its side) no wider than the height allows, so the card keeps to the screen's height (a tall card
  // with large text on a small phone still puts the action a short scroll below). On a wide
  // screen the gap grows so the neighbours still show only an edge (about a fifth of a card), never most of one.
  const cardWidth = Math.round(Math.max(160, Math.min(460, width * cardShare, screen.height * 0.45)));
  const step = cardWidth + Math.max(12, Math.round((width - cardWidth) / 2 - cardWidth * 0.22));
  const [cardHeight, setCardHeight] = useState(0);
  // The card the focus moves to once it reaches the middle (a keyboard or screen reader step), then cleared; it holds
  // only for the results it was asked in (a filter or a search in between asks nothing).
  const [followTo, setFollowTo] = useState<{ at: number; ids: string } | null>(null);
  const followed = useCallback(() => setFollowTo(null), []);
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
  // The settle in progress: whatever takes the stage from it (a grab, another settle, new results) stops its landing too.
  const landing = useRef<(() => void) | null>(null);
  useEffect(() => () => landing.current?.(), []);
  useEffect(() => {
    if (heading.get() === index) return;
    landing.current?.();
    heading.set(index);
    cancelAnimation(position);
    position.set(index);
  }, [index, heading, position]);

  // The item it settled on is reported when the settle ends, so the screen's work (the counter, the action, the cards
  // drawn around the new middle) never lands on the settle's first frames. A drag that catches it midway reports later.
  // If the settle's end is never told, the card is put in the middle and reported all the same: without it the action
  // under the stage would stay that of the card before.
  const report = useCallback((target: number) => {
    if (ids[target] && ids[target] !== ids[index]) onFocus(ids[target]);
  }, [ids, index, onFocus]);
  const settleOn = useCallback((target: number) => {
    heading.set(target);
    if (ids[target] && ids[target] !== ids[index]) onStep?.();
    landing.current?.();
    landing.current = landTiming(position, target, reduced ? SETTLE_REDUCED : SETTLE, () => report(target));
  }, [heading, ids, index, onStep, position, reduced, report]);

  // New results (a filter, a search, a refresh with other items): their pictures are fetched ahead, and the stage fades
  // in over 180 ms instead of showing empty cards for a frame.
  const idsKey = ids.join(",");
  const appear = useSharedValue(1);
  const shownKey = useRef(idsKey);
  const fetchAhead = useRef(prefetch);
  useEffect(() => { fetchAhead.current = prefetch; });
  useEffect(() => {
    fetchAhead.current?.(items);
    if (shownKey.current === idsKey) return;
    shownKey.current = idsKey;
    appear.set(withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: 180, easing: EASE_OUT, reduceMotion: ReduceMotion.System })));
    // The items are read through the key: the same ids in a new array fetch nothing new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appear, idsKey]);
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
      // Her finger takes over: a keyboard step it interrupts moves no focus when the drag settles elsewhere.
      setFollowTo(null);
      landing.current?.();
      cancelAnimation(position);
      anchor.set(heading.get());
      origin.set((position.get() - heading.get()) * live.current.step);
    },
    onPanResponderMove: (_, g) => { position.set(galleryPosition(anchor.get(), origin.get() + g.dx, live.current.step, live.current.count)); },
    onPanResponderRelease: (_, g) => { draggedAt.current = Date.now(); live.current.settleOn(galleryTarget(anchor.get(), position.get(), g.vx, live.current.count)); },
    onPanResponderTerminate: () => { draggedAt.current = Date.now(); live.current.settleOn(anchor.get()); },
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
  }));

  if (!count) return null;
  const current = items[index];
  const [from, to] = galleryWindow(index, count);
  const shown = items.slice(from, to + 1);
  const stageHeight = stageInsets.top + (cardHeight || cardWidth * 1.6) + stageInsets.bottom;
  const action = footer(current);
  // `follow`: a step from the keyboard or a screen reader's action, whose focus moves on to the new middle card (the one
  // it was on is hidden once it leaves the middle). A tap on a neighbour's edge moves no focus.
  const go = (delta: number, follow = false) => {
    const target = Math.min(count - 1, Math.max(0, index + delta));
    if (target === index) return;
    if (follow) setFollowTo({ at: target, ids: idsKey });
    settleOn(target);
  };
  const guard = (act: () => void) => unlessJustDragged(draggedAt, act);
  return (
    <View style={{ gap: GAP }} testID={testID}>
      {toolbar?.({
        position: count > 1 ? galleryCounter(index, count) : null,
        previous: index > 0 ? () => go(-1) : undefined,
        next: index < count - 1 ? () => go(1) : undefined,
      })}
      <Animated.View style={[styles.stage, { marginHorizontal: -bleed, height: stageHeight }, swipeSurface, stageIn]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} {...drag.panHandlers}>
        <View pointerEvents="none" accessible={false} style={[styles.backdrop, { height: Math.round(stageHeight * 0.86), opacity: dim ? 0.5 : 1 }]}>
          <View style={StyleSheet.absoluteFill}>{backdropFallback}</View>
          {shown.map((item, k) => {
            const picture = renderBackdrop(item);
            return picture == null ? null : <Backdrop key={ids[from + k]} index={from + k} position={position} reduced={reduced}>{picture}</Backdrop>;
          })}
          <GradientFill colors={[page, `${page}00`, `${page}00`, page]} locations={[0, 0.08, 0.5, 1]} />
        </View>
        {width > 0 && shown.map((item, k) => {
          const at = from + k;
          const active = at === index;
          return (
            <GalleryCard key={ids[at]} index={at} active={active} count={count} position={position} reduced={reduced}
              width={cardWidth} left={(width - cardWidth) / 2} top={stageInsets.top} step={step} minHeight={cardHeight} onHeight={onCardHeight}
              label={labelOf(item, count > 1 ? galleryCounter(at, count) : null)} hint={hint} steps={steps} edge={edgeOf?.(item)} testID={active ? `${testID}-card` : undefined}
              onOpen={() => guard(() => (active ? onOpen(item) : go(at - index)))} onStep={go} takeFocus={followTo?.at === at && followTo.ids === idsKey} onFocusTaken={followed} restoreFocus={active ? restoreFocus : undefined}
              overlay={renderOverlay?.(item, active, guard)}>
              {(pressed) => renderCard(item, { active, pressed, inner: cardWidth - PAD * 2 })}
            </GalleryCard>
          );
        })}
      </Animated.View>
      {count > 1 && !toolbar && (dots
        ? <PageDots count={count} index={index} position={position} reduced={reduced} onPick={(at) => go(at - index)} color={theme.brand} idle={theme.line}
            labelOf={(at) => dots(items[at], galleryCounter(at, count))} testID={`${testID}-dots`} />
        : <T size={13} color={theme.inkSoft} center style={tabular} accessible={false} importantForAccessibility="no">{galleryCounter(index, count)}</T>)}
      {action != null && action !== false && <View style={styles.action}>{action}</View>}
    </View>
  );
}

/** One item's picture in the backdrop. The pictures fade through the page with the drag's progress: the leaving one
 * fades out as the coming one fades in, both faint at the halfway point, so two pictures never mix into a muddy grey;
 * with motion, they drift a little against the cards. */
const Backdrop = memo(function Backdrop({ index, position, reduced, children }: { index: number; position: SharedValue<number>; reduced: boolean; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const d = index - position.get();
    // 1 in the middle, 0 an item away; the picture shows only over the nearer two thirds of the way.
    const near = 1 - Math.min(1, Math.abs(d));
    const opacity = Math.max(0, Math.min(1, (near - 0.35) / 0.65));
    return { opacity, transform: [{ translateX: reduced ? 0 : -d * 28 }] };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, { left: -32, right: -32 }, style]}>{children}</Animated.View>;
});

type CardProps = {
  index: number; active: boolean; count: number; position: SharedValue<number>; reduced: boolean;
  width: number; left: number; top: number; step: number; minHeight: number; onHeight: (h: number) => void;
  label: string; hint: { one: string; many: string }; steps: { next: string; previous: string }; edge?: { color: string; width: number }; testID?: string;
  onOpen: () => void; onStep: (delta: number, follow: boolean) => void; overlay?: ReactNode; children: (pressed: boolean) => ReactNode;
  /** Move the focus here once this card is in the middle (it was reached by the keyboard or a screen reader's action). */
  takeFocus: boolean; onFocusTaken: () => void; restoreFocus?: number;
};

/** A vertical card. Only the card in the middle is read by a screen reader: it opens the item, says where she is and
 * carries the next and previous item as actions; the cards at the edges are only there for the eye and the finger. With
 * a keyboard (the web, a hardware keyboard), the arrows step as the cards lie: ← the next item, → the previous one
 * (WCAG 2.5.7, an alternative to the drag), and the focus follows the card into the middle. */
function GalleryCard({ index, active, count, position, reduced, width, left, top, step, minHeight, onHeight, label, hint, steps, edge, testID,
  onOpen, onStep, overlay, takeFocus, onFocusTaken, children, restoreFocus }: CardProps) {
  const theme = useUITheme();
  const self = useRef<React.ComponentRef<typeof View>>(null);
  // The keyboard's focus as a brand ring following the card's corners (2 px, 3 px out), never the browser's square
  // outline; a tap or a click focuses the card on the web too, and shows no ring (`:focus-visible`).
  const [ring, setRing] = useState(false);
  const lastRestore = useRef(restoreFocus);
  useEffect(() => {
    const returning = restoreFocus != null && restoreFocus > 0 && lastRestore.current !== restoreFocus;
    lastRestore.current = restoreFocus;
    if (!active || (!takeFocus && !returning)) return;
    const node = self.current;
    if (node) {
      // The web's keyboard focus; on a phone, the screen reader's (TalkBack, VoiceOver).
      if (Platform.OS === "web") (node as unknown as { focus?: (o?: { preventScroll: boolean }) => void }).focus?.({ preventScroll: true });
      else AccessibilityInfo.sendAccessibilityEvent(node, "focus");
    }
    onFocusTaken();
  }, [active, takeFocus, onFocusTaken, restoreFocus]);
  const pose = useAnimatedStyle(() => {
    const d = index - position.get();
    const p = cardPose(d, reduced);
    // Later items wait on the left (right to left): the card moves left as its distance grows.
    return { opacity: p.fade, transform: [{ translateX: -d * step }, { translateY: p.lift }, { rotate: `${p.rotate}deg` }, { scale: p.scale }] };
  });
  return (
    <Animated.View style={[styles.slot, { width, left, top }, pose]}
      accessibilityElementsHidden={!active} importantForAccessibility={active ? "auto" : "no-hide-descendants"} aria-hidden={!active}>
      <Pressable ref={self} onPress={onOpen} onLayout={(e) => onHeight(e.nativeEvent.layout.height)} unstable_pressDelay={90}
        // The edges are hidden from a screen reader, so the keyboard skips them too: Tab reaches the middle card only.
        focusable={active} tabIndex={active ? 0 : -1}
        onFocus={(e) => setRing(Platform.OS !== "web" || !!(e.target as unknown as { matches?: (q: string) => boolean }).matches?.(":focus-visible"))}
        onBlur={() => setRing(false)}
        style={{ borderRadius: theme.radius.lg, outlineStyle: "solid", outlineWidth: ring ? 2 : 0, outlineColor: theme.brand, outlineOffset: 3 }}
        onKeyDown={count > 1 ? (e) => {
          const key = e.nativeEvent.key;
          if (key !== "ArrowLeft" && key !== "ArrowRight") return;
          e.preventDefault();
          onStep(key === "ArrowLeft" ? 1 : -1, true);
        } : undefined}
        accessibilityRole="button" accessibilityLabel={label}
        accessibilityHint={count > 1 ? hint.many : hint.one}
        accessibilityActions={count > 1 ? [{ name: "increment", label: steps.next }, { name: "decrement", label: steps.previous }, { name: "activate" }] : [{ name: "activate" }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "increment") onStep(1, true);
          else if (e.nativeEvent.actionName === "decrement") onStep(-1, true);
          else onOpen();
        }}
        testID={testID}>
        {({ pressed }) => (
          <View style={[styles.card, { minHeight, backgroundColor: pressed && active ? theme.surfaceAlt : theme.surface, borderRadius: theme.radius.lg,
            borderColor: edge?.color ?? theme.line, borderWidth: edge?.width ?? 1 }]}>
            {children(pressed)}
          </View>
        )}
      </Pressable>
      {overlay}
    </Animated.View>
  );
}

// ─── The toggle ──────────────────────────────────────────────────────────────────────────────────────────────────────

export type ViewToggleOption<K extends string> = { key: K; label: string; icon: (color: string) => ReactNode };

/** Two views side by side («بطاقات» and «قائمة»), with how many items the results hold. The chosen one sits on a light
 * pill (the solid brand stays with the chosen filter and the primary action, the 10% of the screen), readable at every
 * moment while the pill slides between them in 160 ms (a few-times-a-day choice), retargeting on a quick second tap.
 * Each choice is as wide as its label needs (large text never cuts a word), and the count moves under the toggle when
 * the line is too short. */
export function ViewToggle<K extends string>({ label, options, value, onChange, aside, testID, onTick, minTarget }: {
  /** The group's accessible name («طريقة عرض الجوائز»). */
  label: string;
  options: ViewToggleOption<K>[];
  value: K;
  onChange: (next: K) => void;
  /** Beside the toggle: how many items the results hold. */
  aside?: string;
  testID?: string;
  onTick?: () => void;
  minTarget?: number;
}) {
  const theme = useUITheme();
  // Where each choice sits in the track (x from the track's left edge, width), measured: the pill travels between them.
  const [places, setPlaces] = useState<Partial<Record<K, { x: number; width: number }>>>({});
  const first = options[0], second = options[1];
  const from = first ? places[first.key] : undefined, to = second ? places[second.key] : undefined;
  const chosen = Math.max(0, options.findIndex((option) => option.key === value));
  const at = useSharedValue(chosen);
  useEffect(() => { at.set(withTiming(chosen, { duration: 160, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System })); }, [chosen, at]);
  const pill = useAnimatedStyle(() => {
    if (!from || !to) return { opacity: 0 };
    const t = at.get();
    return { opacity: 1, width: from.width + (to.width - from.width) * t, transform: [{ translateX: from.x + (to.x - from.x) * t }] };
  });
  return (
    <View style={[rtlRow, { justifyContent: "space-between", flexWrap: "wrap", columnGap: 8, rowGap: 4 }]}>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} testID={testID} style={[styles.track, { backgroundColor: theme.brandSoft }]}>
        <Animated.View pointerEvents="none" style={[styles.pill, { backgroundColor: theme.surface }, pill]} />
        {options.map((option) => {
          const active = option.key === value;
          return (
            <Pressable key={option.key} accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{ checked: active }} aria-checked={active}
              hitSlop={{ top: 4, bottom: 4 }} onPress={() => { if (!active) { onTick?.(); onChange(option.key); } }}
              onLayout={(e) => {
                const { x, width } = e.nativeEvent.layout;
                setPlaces((prev) => (prev[option.key]?.x === x && prev[option.key]?.width === width ? prev : { ...prev, [option.key]: { x, width } }));
              }}
              style={({ pressed }) => [styles.segment, minTarget != null && { minHeight: minTarget, minWidth: minTarget }, pressed && { opacity: 0.8 }]}>
              {option.icon(active ? theme.brand : theme.inkSoft)}
              <T size={13} bold color={active ? theme.brand : theme.inkSoft}>{option.label}</T>
            </Pressable>
          );
        })}
      </View>
      {!!aside && <T size={13} color={theme.inkSoft} style={tabular} accessibilityLiveRegion="polite">{aside}</T>}
    </View>
  );
}

// ─── The row she arrives on ─────────────────────────────────────────────────────────────────────────────────────────

/** A brand ring that glows once around the row she arrived on from the cards (in 220 ms, held, then out in 600 ms).
 * Reduced motion: it shows at once and leaves with the row's arrival, without fading. Place it last inside the row. */
export function RevealRing({ reduced: reducedProp }: { reduced?: boolean }) {
  const theme = useUITheme();
  const kitReduced = useReduceMotion();
  const reduced = reducedProp ?? kitReduced;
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
    style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.lg, borderCurve: "continuous", borderWidth: 2, borderColor: theme.brand }, style]} />;
}

const styles = StyleSheet.create({
  stage: { overflow: "hidden", userSelect: "none" },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0 },
  slot: { position: "absolute" },
  card: { borderCurve: "continuous", padding: PAD, gap: GAP, alignItems: "center", ...cardShadow },
  action: { alignItems: "center", minHeight: 48 },
  track: { ...rtlRow, padding: 4, borderRadius: 999 },
  pill: { position: "absolute", top: 4, bottom: 4, left: 0, borderRadius: 999, borderCurve: "continuous", ...cardShadow },
  segment: { ...rtlRow, gap: 6, justifyContent: "center", minHeight: 40, minWidth: 96, paddingHorizontal: 12, borderRadius: 999 },
});
