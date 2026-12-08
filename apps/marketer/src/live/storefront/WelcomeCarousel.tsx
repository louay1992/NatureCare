import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppState, Linking, PanResponder, Platform, Pressable, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from "react-native";
import { swipeSurface } from "@naturecare/ui";
import { fingerTrail, sheetLeave } from "@naturecare/ui/src/sheetDrag";
import { watchScreenReader } from "../../design/screenReader";
import { carouselIndex, carouselSettle, carouselStep, type CarouselPlace } from "./carouselPosition";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowLeft, ArrowUpLeft, ChevronLeft, ChevronRight, Leaf, Pause, Play, type LucideIcon } from "lucide-react-native";
import Animated, { cancelAnimation, Easing, FadeIn, FadeInLeft, FadeInRight, ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { Txt } from "../../design/kit";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, useTextScale, themedStyles } from "../../design/Theme";
import { MotionIcon } from "../../design/MotionIcon";
import { LiveBrandMark } from "../BrandLogo";
import { client } from "../api";
import { recordCampaign } from "../programme";
import type { Catalog, Profile } from "../model";
import { coverOf } from "../parts";
import { IconButton, rtlRow, Sheet } from "./controls";
import { readHomeCards, type HomeCard, type HomeDestination } from "./homeCards";
import { springRelease, useReducedMotionSetting } from "../../design/motion";
import { pagerStep, pagerTrack } from "./zoomMath";
import { swallowDragClick } from "./dragClick";
import { PlaybackIcon } from "../../design/StateIcon";
import { homeCardTitles, type HomeLayout, type PersonalCard } from "./personalHome";

const web = Platform.OS === "web";
// In the browser the one growth of the stage (a taller card seen for the first time) glides instead of jumping.
const stageGrowth = { transitionProperty: "min-height", transitionDuration: "240ms", transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)" } as object;
type Slide = { id: string; campaignId?: string; title: string; description?: string; image?: string; banner?: boolean; action?: string; destination?: HomeDestination; personal?: PersonalCard };
const blankCards: HomeCard[] = [];
const dwell = 6800;
const stampOf = (e: GestureResponderEvent) => {
  const t = e.nativeEvent.timestamp;
  return typeof t === "number" && t > 0 ? t : Date.now();
};

function CarouselControl({ icon, label, onPress, visual }: { icon: LucideIcon; label: string; onPress: () => void; visual?: React.ReactNode }) {
  const color = usePalette();
  const styles = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [styles.controlButton, pressed && styles.controlPressed]}>
    {({ pressed }) => visual ?? <MotionIcon icon={icon} color={color.onHero} size={19} pressed={pressed} />}
  </Pressable>;
}

export function WelcomeCarousel({ owner, profile, catalog, cartCount, active, revised, startOrder, open, layout, renderPersonal, pausePromotions, trackingAvailable = false }: {
  owner: string;
  profile: Profile;
  catalog: Catalog;
  cartCount: number;
  active: boolean;
  revised: number;
  startOrder: () => void;
  open: (destination: HomeDestination) => void;
  layout: HomeLayout;
  pausePromotions: boolean;
  trackingAvailable?: boolean;
  renderPersonal: (kind: PersonalCard, navigation?: React.ReactNode) => React.JSX.Element;
}) {
  const color = usePalette();
  const styles = useStyles();
  const { width, fontScale } = useWindowDimensions();
  const textScale = useTextScale();
  const showArtwork = width >= 360 && fontScale * textScale <= 1.25;
  const [cards, setCards] = useState(blankCards);
  // Until the campaigns' feed has answered once, the list can still shrink and grow under her (carouselSettle).
  const [feedAnswered, setFeedAnswered] = useState(false);
  const [time, setTime] = useState(Date.now);
  // The tracking card first when it is offered; a card that leaves while the home loads keeps her place (carouselPosition).
  const [place, setPlace] = useState<CarouselPlace>({ id: "personal:tracking", at: 0, waits: true });
  const [direction, setDirection] = useState(0);
  // The last turn was a swipe: the next card arrives with the finger's motion (from the other edge), not the fade.
  const [swiped, setSwiped] = useState(false);
  const [paused, setPaused] = useState(false);
  // Readers can navigate with buttons without automatic changes interrupting focus.
  const [screenReader, setScreenReader] = useState(false);
  // The web cannot tell, so there the cards keep turning (watchScreenReader); reduced motion still stops them.
  useEffect(() => watchScreenReader(setScreenReader), []);
  const [holding, setHolding] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [failedLink, setFailedLink] = useState("");
  const [campaignDetails, setCampaignDetails] = useState<Slide>();
  // Followed live: turning «تقليل الحركة» on mid-session stops the turning cards and the swipe's motion at once.
  const reduced = useReducedMotionSetting();
  const canPlay = !reduced && !screenReader && !pausePromotions;
  const drag = useSharedValue(0);
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateX: drag.get() }] }));
  const heroWidth = useRef(0);
  // The stage keeps the height of the tallest card she has seen at this width and text size, so turning to a shorter
  // card (by hand or by the timer) never pulls the page under the carousel up and back down. It only grows, once per
  // taller card, and starts again when the width or the text size changes (stageKey).
  const stageKey = `${Math.round(width)}:${fontScale * textScale}`;
  const [stage, setStage] = useState({ key: stageKey, height: 0 });
  const stageHeight = stage.key === stageKey ? stage.height : 0;
  const measureSlide = useCallback((height: number) => {
    setStage((current) => current.key !== stageKey ? { key: stageKey, height }
      : height > current.height + 0.5 ? { key: stageKey, height } : current);
  }, [stageKey]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!active || !foreground) return;
    const controller = new AbortController();
    const feed = async () => {
      const response = await client.rpc("marketer_scheduled_cards").abortSignal(controller.signal);
      if (response.error?.code === "PGRST202" || response.status === 404) {
        return client.rpc("marketer_home_card_feed").abortSignal(controller.signal);
      }
      return response;
    };
    void feed().then(({ data, error }) => {
      if (controller.signal.aborted) return;
      setFeedAnswered(true);
      if (!error) { setTime(Date.now()); setCards(readHomeCards(data)); }
    }).then(undefined, () => { if (!controller.signal.aborted) setFeedAnswered(true); });
    return () => controller.abort();
  }, [active, foreground, revised]);

  useEffect(() => {
    const expiry = cards.map((card) => card.expiresAt).filter((date): date is number => date != null && date > time);
    if (!expiry.length) return;
    const timeout = setTimeout(() => setTime(Date.now()), Math.min(2147483647, Math.max(20, Math.min(...expiry) - Date.now() + 10)));
    return () => clearTimeout(timeout);
  }, [cards, time]);

  const greeting = `أهلاً ${profile.name.trim().split(/\s+/)[0] || "بكِ"}`;
  const slides = useMemo(() => {
    const products = catalog.products.filter(coverOf).slice(0, 3);
    const valid = cards.filter(({ destination, expiresAt }) => {
      if (expiresAt != null && expiresAt <= time) return false;
      if (destination?.type === "product") return catalog.products.some((product) => product.id === destination.value);
      if (destination?.type === "category") return catalog.categories.some((category) => category.id === destination.value);
      return true;
    });
    const promos: Slide[] = valid.length ? valid.map((card) => ({
      ...card,
      id: "campaign:" + card.id,
      campaignId: card.id,
      banner: true,
      action: card.destination?.type === "web" ? "زيارة الموقع" :
        card.destination?.type === "product" ? "عرض المنتج" : "افتحي الإعلان",
    })) : products.map((product) => ({
      id: "product:" + product.id,
      title: product.name,
      image: coverOf(product),
      action: "عرض المنتج",
      destination: { type: "product", value: product.id },
    }));
    return [
      { id: "welcome", title: greeting, image: products[0] && coverOf(products[0]), action: cartCount ? `أكملي السلة (${cartCount})` : "استكشفي المنتجات" },
      ...layout.cards.filter((kind) => kind !== "tracking" || trackingAvailable).map((personal) => ({ id: "personal:" + personal, title: homeCardTitles[personal], personal })),
      ...promos,
    ];
  }, [cards, catalog.categories, catalog.products, cartCount, greeting, layout.cards, time, trackingAvailable]);

  const ids = useMemo(() => slides.map((item) => item.id), [slides]);
  const index = carouselIndex(ids, place);
  // Her card left the list: the card shown takes its place now, while rendering (React's adjust-on-change pattern).
  const settled = carouselSettle(ids, place, !feedAnswered);
  if (settled !== place) setPlace(settled);
  const slide: Slide = slides[index];
  const personalVisible = !!slide.personal;
  const showPeek = false; // Full-width card; navigation controls indicate the other cards.
  const advance = useCallback((by: number, manual = false, bySwipe = false) => {
    if (slides.length < 2) return;
    setDirection(by);
    setSwiped(bySwipe);
    setPlace(carouselStep(ids, { id: ids[index], at: index }, by));
    if (manual) setPaused(true);
  }, [ids, index, slides.length]);
  useEffect(() => {
    if (!active || !foreground || !canPlay || paused || holding || personalVisible || slides.length < 2) return;
    const timer = setTimeout(() => advance(1), dwell);
    return () => clearTimeout(timer);
  }, [active, advance, canPlay, foreground, holding, paused, personalVisible, slides.length]);

  // The swipe (shop-05): the card follows the finger one to one (with only one card it gives with the rubber band), and
  // the release is judged by where it is heading (zoomMath's pagerStep): a slow drag past half the card or a short quick
  // flick turns it, anything else springs home with the finger's speed. A turn sends the card off along the swipe at the
  // finger's speed (sheet.ts's exit curve) and brings the next one in from the other edge on the release spring; right
  // to left, a finger moving right brings the next card in from the left. A card caught mid-way is taken where it is.
  // Reduced motion: the card still follows the finger, and the turn or the way back is at once.
  const live = useRef({ advance, count: slides.length, reduced });
  useEffect(() => { live.current = { advance, count: slides.length, reduced }; }, [advance, slides.length, reduced]);
  const [trail] = useState(() => fingerTrail());
  const grab = useRef(0);
  // While a card leaves, comes in or springs home, a touch stops it where it is and is no tap (a scroll view in motion).
  const moving = useRef(false);
  const halt = useCallback(() => { moving.current = false; }, []);
  // A swipe that turned the card: the next card enters from -step·width with the release's speed once it is mounted.
  const entering = useRef<{ step: number; velocity: number } | null>(null);
  const arrive = useCallback((step: number, velocity: number) => {
    if (live.current.count < 2) { drag.set(withSpring(0, springRelease(0), (finished) => { if (finished) runOnJS(halt)(); })); return; }
    entering.current = { step, velocity };
    live.current.advance(step, true, true);
  }, [drag, halt]);
  const swipe = useMemo(() => {
    const note = (e: GestureResponderEvent) => trail.note(stampOf(e), e.nativeEvent.pageX, e.nativeEvent.pageY);
    const home = (velocity: number) => {
      if (live.current.reduced) { cancelAnimation(drag); moving.current = false; drag.set(0); return; }
      moving.current = true;
      drag.set(withSpring(0, springRelease(velocity), (finished) => { if (finished) runOnJS(halt)(); }));
    };
    // PanResponder stores these callbacks and invokes them only during a gesture.
    // eslint-disable-next-line react-hooks/refs
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => moving.current,
      onMoveShouldSetPanResponderCapture: (_, gesture) => Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
      onPanResponderGrant: (e) => {
        setHolding(true);
        trail.reset();
        note(e);
        cancelAnimation(drag);
        moving.current = false;
        grab.current = drag.get();
      },
      onPanResponderMove: (e, gesture) => {
        note(e);
        const many = live.current.count > 1;
        drag.set(pagerTrack(grab.current + gesture.dx, heroWidth.current, many, many));
      },
      onPanResponderRelease: (e, gesture) => {
        setHolding(false);
        // A mouse let go over the card does not open it.
        swallowDragClick(e);
        const width = heroWidth.current, many = live.current.count > 1;
        const offset = grab.current + gesture.dx;
        const velocity = trail.velocity(stampOf(e)).x;
        const step = pagerStep({ offset, velocity, width, canNext: many, canPrev: many });
        if (!step) { home(velocity); return; }
        if (live.current.reduced) { cancelAnimation(drag); drag.set(0); live.current.advance(step, true); return; }
        const { duration, bezier } = sheetLeave({ offset: Math.abs(offset), velocity: velocity * step, height: width });
        moving.current = true;
        drag.set(withTiming(step * width, { duration, easing: Easing.bezier(...bezier), reduceMotion: ReduceMotion.System }, (finished) => {
          if (finished) runOnJS(arrive)(step, velocity);
        }));
      },
      onPanResponderTerminate: () => { setHolding(false); home(0); },
    });
  }, [arrive, drag, trail, halt]);
  // The next card, mounted off the other edge, comes in on the release spring. Should the turn not happen (the list
  // changed under her), the card shown comes back instead of staying off screen.
  useLayoutEffect(() => {
    const coming = entering.current;
    if (!coming) return;
    entering.current = null;
    const from = -coming.step * heroWidth.current;
    moving.current = true;
    drag.set(withSequence(withTiming(from, { duration: 0 }), withSpring(0, springRelease(coming.velocity), (finished) => { if (finished) runOnJS(halt)(); })));
  }, [slide.id, drag, halt]);
  useEffect(() => {
    if (!entering.current) return;
    const timer = setTimeout(() => { if (entering.current) { entering.current = null; drag.set(withSpring(0, springRelease(0), (finished) => { if (finished) runOnJS(halt)(); })); } }, 120);
    return () => clearTimeout(timer);
  });

  const welcome = slide.id === "welcome";
  function runAction() {
    if (welcome) { startOrder(); return; }
    if (slide.campaignId) void recordCampaign(owner, slide.campaignId, slide.destination ? "click" : "open").catch(() => {});
    const destination = slide.destination;
    if (destination?.type === "web") {
      void Linking.openURL(destination.value).catch(() => setFailedLink(slide.id));
    } else if (destination) {
      open(destination);
    } else if (slide.campaignId) {
      setCampaignDetails(slide);
    }
  }

  // Arrows, pips and the timer turn the card with a short directional fade; a swipe brings it with the finger instead.
  const transition = swiped ? undefined : (direction > 0 ? FadeInLeft : direction < 0 ? FadeInRight : FadeIn).duration(310).reduceMotion(ReduceMotion.System);
  const ActionIcon = slide.destination?.type === "web" ? ArrowUpLeft : ArrowLeft;
  const trackingNavigation = slide.personal === "tracking" && slides.length > 1 ? <View style={styles.compactControls} testID="tracking-card-navigation">
    <IconButton icon={ChevronRight} label="البطاقة السابقة" dark onPress={()=>advance(-1,true)}/>
    <View accessible accessibilityLabel={`البطاقة ${index+1} من ${slides.length}`}><Txt kind="caption" tone="onHero">{index+1} من {slides.length}</Txt></View>
    <IconButton icon={ChevronLeft} label="البطاقة التالية" dark onPress={()=>advance(1,true)}/>
  </View> : undefined;
  return (
    <View style={styles.rail} >
    <View style={[styles.hero, styles.fullCard]} onLayout={(event) => { heroWidth.current = event.nativeEvent.layout.width; }}>
      {/* One gradient behind the slide and its controls, so the controls do not read as a separate dark band. */}
      <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 0.97, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
      <Animated.View key={slide.id} entering={transition} style={[swipeSurface, stageHeight > 0 && { minHeight: stageHeight }, web && !reduced && stageGrowth]} {...swipe.panHandlers} testID="welcome-swipe">
        <Animated.View style={[styles.stage, dragStyle]} onLayout={(event) => measureSlide(event.nativeEvent.layout.height)}>
        {slide.personal ? renderPersonal(slide.personal,trackingNavigation) : <Pressable
          accessible={!!slide.action}
          accessibilityRole={slide.action ? "button" : undefined}
          accessibilityLabel={slide.action}
          accessibilityHint={slide.title}
          disabled={!slide.action}
          onPressIn={() => setHolding(true)}
          onPressOut={() => setHolding(false)}
          onFocus={() => setPaused(true)}
          onPress={runAction}
          style={({ pressed }) => [styles.slide, pressed && styles.pressed]}
        >
          {slide.banner && slide.image && (
            <>
              <Image source={slide.image} accessibilityLabel={slide.title} contentFit="cover" cachePolicy="memory-disk"
                recyclingKey={slide.image} transition={reduced ? 0 : 180} style={StyleSheet.absoluteFill} />
              <LinearGradient colors={["rgba(8,29,24,0.96)", "rgba(8,29,24,0.78)", "rgba(8,29,24,0.18)"]}
                locations={[0, 0.53, 1]} start={{ x: 1, y: 1 }} end={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
            </>
          )}
          {showPeek && !slide.banner && !!slide.image && <Image source={slide.image} contentFit="cover" cachePolicy="memory-disk"
            accessible={false} transition={reduced ? 0 : 150} style={[StyleSheet.absoluteFill, { opacity: 0.13 }]} />}
          <View style={styles.copy}>
            <View style={styles.eyebrow}>
              <Leaf color={color.gold} size={16} />
              <Txt kind="caption" tone="onHero" numberOfLines={1} style={styles.eyebrowText}>{welcome ? profile.team || "NatureCare" : greeting}</Txt>
            </View>
            <Txt kind="title" tone="onHero" accessibilityRole="header" numberOfLines={2}>{slide.title}</Txt>
            {!!slide.description && <Txt kind="small" tone="onHero" numberOfLines={2} style={styles.description}>{slide.description}</Txt>}
            {slide.action && (
              <View style={styles.cta}>
                <Txt kind="small" style={[styles.bold, { color: color.heroTo }]}>{slide.action}</Txt>
                <ActionIcon size={17} color={color.heroTo} />
              </View>
            )}
            {failedLink === slide.id && <Txt kind="caption" tone="onHero" accessibilityLiveRegion="polite">تعذّر فتح الرابط. حاولي مجدداً.</Txt>}
          </View>
          {showArtwork && !showPeek && !slide.banner && (!!slide.image || welcome) && (
            <View style={styles.art} accessible={false}>
              <View style={styles.halo} />
              {slide.image ? <Image source={slide.image} contentFit="cover" cachePolicy="memory-disk"
                transition={reduced ? 0 : 150} recyclingKey={slide.image} style={styles.cover} />
                : <LiveBrandMark size={64} animated={active && foreground && !reduced} />}
            </View>
          )}
        </Pressable>}
        </Animated.View>
      </Animated.View>
      {slides.length > 1 && slide.personal !== "tracking" && (
        <View style={styles.controls}>
          <View style={styles.arrows}>
            <CarouselControl icon={ChevronRight} label="البطاقة السابقة" onPress={() => advance(-1, true)} />
            <CarouselControl icon={ChevronLeft} label="البطاقة التالية" onPress={() => advance(1, true)} />
          </View>
          <View accessible accessibilityLabel={`البطاقة ${index + 1} من ${slides.length}`} style={styles.pips}>
            {slides.length <= 6 ? slides.map((item, i) => <View key={item.id} style={[styles.pip, i === index && styles.pipActive]} />)
              : <Txt kind="caption" tone="onHero">البطاقة {index + 1} من {slides.length}</Txt>}
          </View>
          {canPlay && !personalVisible && <CarouselControl icon={paused ? Play : Pause} label={paused ? "تشغيل التنقل التلقائي" : "إيقاف التنقل التلقائي"}
            visual={<PlaybackIcon playing={!paused} ink={color.onHero} />} onPress={() => setPaused(!paused)} />}
        </View>
      )}
    </View>
      {campaignDetails && <Sheet title={campaignDetails.title} onClose={() => setCampaignDetails(undefined)}>
        {campaignDetails.image && <Image source={campaignDetails.image} contentFit="contain" style={{ height: 180 }} accessibilityLabel={campaignDetails.title} />}
        {!!campaignDetails.description && <Txt>{campaignDetails.description}</Txt>}
      </Sheet>}
    </View>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  rail: { ...rtlRow, alignItems: "stretch", gap: space.sm },
  fullCard: { flex: 1 },
  peek: { flex: 1, minWidth: 0, borderRadius: radius.xl, overflow: "hidden", backgroundColor: color.heroTo },
  peekBody: { position: "absolute", top: 0, bottom: 0, right: 0 },
  peekCopy: { flex: 1, padding: space.lg, justifyContent: "center" },
  peekFade: { position: "absolute", top: 0, bottom: 0, left: 0, width: 22 },
  hero: { borderRadius: corners.xl, backgroundColor: color.heroFrom, overflow: "hidden", borderCurve: "continuous" },
  stage: { flexGrow: 1 },
  slide: { ...rtlRow, flexGrow: 1, alignItems: "stretch", minHeight: touch * 2 + space.lg, overflow: "hidden" },
  copy: { flex: 1, paddingHorizontal: space.lg, paddingVertical: space.md, justifyContent: "center", gap: space.xs },
  eyebrow: { ...rtlRow, gap: space.xs },
  eyebrowText: { flexShrink: 1, color: color.heroMuted },
  bold: { fontFamily: font.bold },
  cta: { ...rtlRow, alignSelf: "flex-end", justifyContent: "center", gap: space.sm, minHeight: touch,
    borderRadius: radius.pill, backgroundColor: color.onHero, paddingHorizontal: space.md, marginTop: space.xs },
  pressed: { opacity: 0.78 },
  description: { maxWidth: 282, alignSelf: "flex-end" },
  art: { width: "29%", justifyContent: "center", alignItems: "center", padding: space.sm, paddingLeft: space.md },
  halo: { position: "absolute", width: "120%", aspectRatio: 1, borderRadius: radius.pill, backgroundColor: color.goldSoft + "24", left: "-30%", top: "-38%" },
  cover: { width: "100%", aspectRatio: 1, maxHeight: 140, borderRadius: corners.lg },
  compactControls: { ...rtlRow, gap: 2, borderRadius: radius.pill, backgroundColor:"rgba(255,255,255,0.06)" },
  controls: { ...rtlRow, justifyContent: "space-between", paddingHorizontal: space.sm, paddingBottom: space.xs },
  arrows: { ...rtlRow, gap: 0 },
  controlButton: { width: touch, minHeight: touch, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  controlPressed: { backgroundColor: color.onHero + "18" },
  pips: { flexDirection: "row-reverse", flex: 1, alignItems: "center", justifyContent: "center", gap: 5 },
  pip: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(229,238,229,0.45)" },
  pipActive: { width: 17, backgroundColor: color.onHero },
}));
