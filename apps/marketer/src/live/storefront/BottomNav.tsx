import { JasmineBar } from "../../design/JasmineBar";
import { useJasmine , usePalette, useTextScale, useThemeName, themedStyles } from "../../design/Theme";
import { useCollectionPalette } from "../collection/collectionPalette";
import React, { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from "react-native";
import { swipeSurface, useWebKeyboard } from "@naturecare/ui";
import { ClipboardList, House, Plus, ShoppingBasket, UserRound, type LucideIcon } from "lucide-react-native";
import Animated, { cancelAnimation, Extrapolation, interpolate, useAnimatedProps, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { runOnUISync } from "react-native-worklets";
import { useFeedback } from "../../design/Feedback";
import { useSound } from "../../sound/SoundProvider";
import { Txt } from "../../design/kit";
import { navLabelFit } from "./navLabel";
import { EASE_OUT, springRelease, timing, useReducedMotionSetting } from "../../design/motion";
import { font, radius, shadow, space, touch } from "../../design/tokens";
import { accentInk } from "../../design/palettes";
import type { StorefrontOptions } from "./preferences";
import { dragClickGuard, liquidOutline, markerDrag, navigationCenter } from "./navigationGeometry";
import { MotionIcon } from "../../design/MotionIcon";
import { BrandIcon, OrderPlusGlyph, markerArrival, orderPress, productTiming, tabBarTop, tabPlay, useIconStyle, useTabMotion } from "../../design/icons";

export const tabLabels = {
  home: "الرئيسية",
  products: "المنتجات",
  orders: "طلباتي",
  account: "حسابي",
} as const;

export type Tab = keyof typeof tabLabels;
const tabs: { key: Tab; Icon: LucideIcon }[] = [
  { key: "home", Icon: House },
  { key: "products", Icon: ShoppingBasket },
  { key: "orders", Icon: ClipboardList },
  { key: "account", Icon: UserRound },
];

const trayTop = 17;
const actionWidth = 74;
const actionSize = 53;
const markerWidth = 44;
const markerHeight = 29;
const tabIconSize = 21;
/** The marker reaches a tab's icon when their edges meet. */
const markerReach = markerWidth / 2 + tabIconSize / 2;
type Pill = { x: number; scale: number; opacity: number };
const AnimatedPath = Animated.createAnimatedComponent(Path);
// Five labels share a phone's width: with the larger app text they cap at 14 so «طلب جديد» and its neighbours keep a gap.
const navLabelSize = (scale: number) => Math.min(14, Math.round(13 * scale));
/** When the touch event happened (ms, the same clock for every event of one gesture), or now when it carries no time. */
/** What made a responder event: in the browser react-native-web passes the DOM event's type (mousemove, touchend...); the
 *  phones only ever see a finger. */
const pointerOf = (e: GestureResponderEvent): "mouse" | "touch" => {
  const type = (e.nativeEvent as { type?: unknown }).type;
  return Platform.OS === "web" && typeof type === "string" && (type.startsWith("mouse") || type.startsWith("pointer")) ? "mouse" : "touch";
};
const eventTime = (e: GestureResponderEvent) => (Number.isFinite(e.nativeEvent?.timestamp) ? e.nativeEvent.timestamp : Date.now());

/** Stops the marker's running animation and returns where it stopped, as one step. On a phone both happen in the same UI
 *  thread turn, so the drag's origin is exactly where the marker came to rest: a cancel from JS reaches the UI thread
 *  later, and the animation would move on past the value read. The web has no UI thread (runOnUISync throws there) and
 *  runs Reanimated's animations on the JS thread, so the cancel and the read are already one synchronous step. */
function catchMarker(cursor: SharedValue<number>) {
  if (Platform.OS === "web") {
    cancelAnimation(cursor);
    return cursor.get();
  }
  return runOnUISync(() => {
    "worklet";
    cancelAnimation(cursor);
    return cursor.get();
  });
}

function collectionOutline(w: number, h: number) {
  const x = w / 2;
  return `M 22 9 H ${x-32} Q ${x-23} 9 ${x-27} 18 C ${x-43} 63 ${x+43} 63 ${x+27} 18 Q ${x+23} 9 ${x+32} 9 H ${w-22} Q ${w} 9 ${w} 31 V ${h} H 0 V 31 Q 0 9 22 9 Z`;
}

function trayOutline(width: number, height: number) {
  const center = width / 2;
  const corner = 22;
  return [
    `M ${corner} ${trayTop} H ${center - 46}`,
    `C ${center - 31} ${trayTop} ${center - 34} 33 ${center - 26} 45`,
    `C ${center - 14} 62 ${center + 14} 62 ${center + 26} 45`,
    `C ${center + 34} 33 ${center + 31} ${trayTop} ${center + 46} ${trayTop}`,
    `H ${width - corner} Q ${width} ${trayTop} ${width} ${trayTop + corner}`,
    `V ${height - corner} Q ${width} ${height} ${width - corner} ${height}`,
    `H ${corner} Q 0 ${height} 0 ${height - corner}`,
    `V ${trayTop + corner} Q 0 ${trayTop} ${corner} ${trayTop} Z`,
  ].join(" ");
}

/** «متحرّك وتفاعلي»: the tab's ink follows the sliding marker. The light ink is always drawn (it vanishes on the light
 *  marker); the dark ink only through a window that moves with the marker. A far tab's icon never disappears before the
 *  marker reaches it, and a tab the marker passes over stays readable on it. */
function MarkerInk({ pill, center, children }: { pill: SharedValue<Pill>; center: number; children: React.ReactNode }) {
  const styles = useStyles();
  const opening = useAnimatedStyle(() => {
    const { x, scale, opacity } = pill.get();
    return { opacity, transform: [{ translateX: x - center }, { scale }] };
  });
  // The drawing inside stays where the tab is: the window's own move and scale, undone.
  const inside = useAnimatedStyle(() => {
    const { x, scale } = pill.get();
    return { transform: [{ scale: 1 / Math.max(scale, 0.01) }, { translateX: center - x }] };
  });
  return <Animated.View pointerEvents="none" style={[styles.inkWindow, opening]}><Animated.View style={[styles.inkLayer, inside]}>{children}</Animated.View></Animated.View>;
}

function NavTab({ name, gallery, Icon, label, active, disabled, attention, floating, play, wait, pill, center, onPress, onPressIn, cell }: {
  name: Tab;
  gallery?: boolean;
  /** «متحرّك وتفاعلي»: changes only when this tab is chosen (useTabMotion); the icon plays then, once. */
  play: number;
  /** «متحرّك وتفاعلي»: when the marker reaches this tab, after the tap (its motion counts from there). */
  wait: number;
  /** «متحرّك وتفاعلي»: the sliding marker and this tab's centre on the bar; null in «كلاسيكي». */
  pill: SharedValue<Pill> | null;
  center: number;
  Icon: LucideIcon;
  label: string;
  active: boolean;
  disabled: boolean;
  attention: boolean;
  floating: boolean;
  onPress: () => void;
  onPressIn: () => void;
  cell?: number;
}) {
  const color = usePalette();
  const styles = useStyles();
  const fit = navLabelFit(navLabelSize(useTextScale()), cell ?? 0);
  const size = gallery ? Math.min(fit.size,12) : fit.size;
  const accent = gallery ? color.heroAccent : color.heroFrom;
  const lift = useSharedValue(active ? 1 : 0);
  useEffect(() => { lift.set(timing(active ? 1 : 0, 240)); }, [active, lift]);
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift.get() * 1.5 }, { scale: 1 + lift.get() * 0.06 }],
  }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityHint={attention ? "توجد طلبات تحتاج متابعة" : undefined}
      accessibilityState={{ selected: active, disabled }}
      aria-selected={active}
      disabled={disabled}
      onPressIn={onPressIn}
      onPress={onPress}
      style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
    >
      {({ pressed }) => <>
        <Animated.View style={[styles.iconFrame, iconStyle, floating && active && styles.hiddenIcon]}>
          {pill && !floating ? <>
            <BrandIcon name="tab" tab={name} active={false} play={0} size={tabIconSize} color={color.heroMuted} strokeWidth={1.75} testID={`brand-icon-tab-${name}-rest`}
              classic={{ draw: () => <MotionIcon icon={Icon} pressed={pressed} selected={false} size={tabIconSize} color={color.heroMuted} strokeWidth={1.75} /> }} />
            <MarkerInk pill={pill} center={center}>
              <BrandIcon name="tab" tab={name} active={active} play={play} wait={wait} size={tabIconSize} color={accent} strokeWidth={active ? 2.25 : 1.75}
                classic={{ draw: () => <MotionIcon icon={Icon} pressed={pressed} selected={active} size={tabIconSize} color={accent} strokeWidth={active ? 2.25 : 1.75} /> }} />
            </MarkerInk>
          </> : <BrandIcon name="tab" tab={name} active={active} play={play} size={21} color={active ? accent : color.heroMuted} strokeWidth={active ? 2.25 : 1.75}
            classic={{ draw: () => <MotionIcon icon={Icon} pressed={pressed} selected={active} size={21} color={active ? accent : color.heroMuted} strokeWidth={active ? 2.25 : 1.75} /> }} />}
          {attention && <View style={styles.dot} />}
        </Animated.View>
        {/* Only the selected tab named (the narrowest pages): its name may use its neighbours' empty room. */}
        {(active || fit.inactive) && <Txt kind="caption" tone="onHero" numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, { fontSize: size, lineHeight: Math.round(size * 1.5) }, active && styles.activeLabel, gallery && active && {color:accent},
          !fit.inactive && cell ? { width: Math.round(cell * 1.8), maxWidth: Math.round(cell * 1.8), alignSelf: "center" } : null]}>{label}</Txt>}
      </>}
    </Pressable>
  );
}

export function BottomNav({ selected, disabled, orderDisabled, attention, select: choose, homeTap, newOrder, mode = "original", swipeEnabled = true }: {
  selected: Tab | null;
  mode?: StorefrontOptions["tabMode"];
  swipeEnabled?: boolean;
  disabled: boolean;
  orderDisabled: boolean;
  attention: boolean;
  select: (tab: Tab) => void;
  homeTap?: () => void;
  newOrder: () => void;
}) {
  const palette = usePalette(), collection = useCollectionPalette();
  const gallery = selected === "products" && mode === "original";
  const color = gallery ? collection : palette;
  const theme = useThemeName();
  const inkOnAccent = accentInk(theme);
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const short = screenWidth < 500 && screenHeight <= 660;
  const feedback = useFeedback();
  const sound = useSound();
  // A new destination, tapped or swiped to, sounds once; the tab already shown stays silent.
  const select = (tab: Tab) => { if (tab !== selected) sound("tab"); choose(tab); };
  const styles = useStyles();
  const labelSize = navLabelSize(useTextScale());
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const current = tabs.findIndex((tab) => tab.key === selected);
  const cursor = useSharedValue(0);
  const measuredWidth = useRef(0);
  const visibility = useSharedValue(current >= 0 ? 1 : 0);
  const press = useSharedValue(0);
  // «متحرّك وتفاعلي»: only the tab being chosen plays; the new-order button rebounds and its plus turns.
  const animatedIcons = useIconStyle() === "animated";
  const dock = useRef<React.ComponentRef<typeof View>>(null);
  const tabMotion = useTabMotion(selected);
  // «متحرّك وتفاعلي»: how far the marker travels to the tab just chosen, so its motion waits for the marker's arrival.
  const [travel, setTravel] = useState({ index: current, last: current, wait: 0 });
  if (travel.index !== current) {
    const from = travel.index >= 0 ? travel.index : travel.last;
    const distance = current >= 0 && from >= 0 && layout.width > 0 ? Math.abs(navigationCenter(layout.width, current) - navigationCenter(layout.width, from)) : 0;
    setTravel({ index: current, last: current >= 0 ? current : from, wait: markerArrival(distance, markerReach) });
  }
  const rebound = useSharedValue(0);
  const turn = useSharedValue(0);
  // «متحرّك وتفاعلي» turned on during a session brings no layout event: the bar measures itself the moment it does.
  useEffect(() => { if (animatedIcons) dock.current?.measureInWindow((_x, top) => tabBarTop.set(top)); }, [animatedIcons]);
  // The swipe reads the bar as it is now through this ref, refreshed after every commit and before the next touch event.
  const live = useRef({ current, width: layout.width, height: layout.height, mode, swipeEnabled, disabled, select });
  useLayoutEffect(() => { live.current = { current, width: layout.width, height: layout.height, mode, swipeEnabled, disabled, select }; });
  // One responder for the bar's whole life. A new PanResponder handed to the dock in the middle of a drag takes over the
  // gesture with a blank gestureState (dx back near 0, and no grant), so the marker snapped back to where the drag began
  // and the release chose from that broken dx. Shell passes `go`, a new function on every render, and Shell re-renders
  // often while a finger is down (polling, toasts, scrolling behind the bar), so rebuilding on `select` did exactly that.
  // PanResponder stores these callbacks and invokes them only during a gesture.
  // The drag's origin lives in this plain JS object, never in a shared value read back from JS (markerDrag says why).
  const [drag] = useState(() => markerDrag(() => catchMarker(cursor)));
  // A mouse that drags the marker and lets go over the tab it started on still sends that tab a click, and the throw was
  // undone by that tab's own press. Only that one click is dropped (dragClickGuard): every real tap begins with its own
  // press, touch input sends no such click, and the phones' Pressable is cancelled when the drag takes the touch.
  const [clickGuard] = useState(() => dragClickGuard<Tab>());
  const [pressTab] = useState(() => (key: Tab) => { if (clickGuard.allows(key)) live.current.select(key); });
  // eslint-disable-next-line react-hooks/refs
  const [swipe] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => {
      const bar = live.current;
      return bar.swipeEnabled && bar.mode === "curve" && !bar.disabled && bar.current >= 0 &&
        Math.abs(gesture.dx) > 14 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.3;
    },
    // Catch the marker where it is. It is often still moving when the drag begins (the 330 ms travel after a tap, the
    // settle after the last swipe): a plain read left that animation running until the first move's write reached the UI
    // thread, and the marker then jumped back to the value read here.
    // Timed by the touch events themselves, not by when JS gets to them: a busy frame between the last move and the lift
    // must not turn a throw into a finger at rest.
    onPanResponderGrant: (e) => { drag.grant(eventTime(e)); },
    onPanResponderMove: (e, gesture) => { cursor.set(drag.position(gesture.dx, live.current.width, eventTime(e))); },
    onPanResponderRelease: (e, gesture) => {
      const bar = live.current;
      // Judged by where the finger was heading (a throw moves a tab, a firm one further; navigationGeometry), and the
      // marker leaves with the finger's speed: a spring, critically damped or 0.8 after a throw, carrying vx toward the
      // centre it settles on (never outward past the bar, and clamped at an end tab). Straight to the centre the bar will show: no first step back
      // toward the old tab, and the bar's retarget below leaves this settle alone (drag.settlingTo), so it is the only
      // motion after the finger lifts. A new drag can still catch the marker mid-settle (the grant cancels it).
      const { target, settle, velocity, end } = drag.release(bar.width, bar.height, bar.current, gesture.dx, gesture.dy, gesture.vx, eventTime(e));
      // A tab at the bar's end: critically damped and clamped there, so a firm throw never carries the round marker past
      // the bar's edge. The inner tabs keep the 0.8 flick spring.
      cursor.set(withSpring(settle, { ...springRelease(velocity, { duration: 380, ...(end ? { flick: false } : {}) }), overshootClamping: end }));
      clickGuard.dragEnd(pointerOf(e));
      if (target != null && target !== bar.current) bar.select(tabs[target].key);
    },
    onPanResponderTerminate: () => {
      const bar = live.current;
      clickGuard.dragEnd("touch");
      cursor.set(timing(navigationCenter(bar.width, bar.current), 230));
    },
    onPanResponderTerminationRequest: () => true,
  }));
  useEffect(() => {
    if (current >= 0 && layout.width > 0) {
      const target = navigationCenter(layout.width, current);
      // After a swipe the marker is already settling on this centre: restarting the 330 ms ease-out from mid-settle gave
      // it a second burst of speed a frame after release. A tap, a resize or a change from elsewhere still travels.
      if (!drag.settlingTo(target)) cursor.set(measuredWidth.current ? timing(target, productTiming.markerTravel) : target);
      measuredWidth.current = layout.width;
    }
    visibility.set(timing(current >= 0 ? 1 : 0, 180));
  }, [current, cursor, drag, layout.width, visibility]);

  const cell = Math.max(0, (layout.width - actionWidth) / 4);
  const crossGap = (center: number) => {
    "worklet";
    const start = cell * 2;
    return interpolate(center, [start - 16, start + 4, start + actionWidth - 4, start + actionWidth + 16], [1, 0, 0, 1], Extrapolation.CLAMP);
  };
  const pill = useDerivedValue<Pill>(() => {
    const center = cursor.get();
    const cross = crossGap(center);
    return { x: center, scale: 0.8 + cross * 0.2, opacity: cross * visibility.get() };
  });
  const outline = useAnimatedProps(() => ({
    d: liquidOutline(layout.width, layout.height, cursor.get(), 32 * crossGap(cursor.get()) * visibility.get()),
  }));
  const marker = useAnimatedStyle(() => {
    const center = cursor.get();
    const cross = crossGap(center);
    return { opacity: cross * visibility.get(), transform: [{ translateX: center - markerWidth / 2 }, { scale: 0.8 + cross * 0.2 }] };
  });
  const ActiveIcon = tabs[current]?.Icon ?? House;
  // The floating marker keeps the last chosen tab while none is selected, so coming back to it replays nothing.
  const markerTab = (tabs[current]?.key ?? tabMotion.last ?? "home") as Tab;
  const actionMotion = useAnimatedStyle(() => ({
    transform: animatedIcons ? [{ scale: 1 - press.get() * 0.06 + rebound.get() * 0.03 }] : [{ scale: 1 - press.get() * 0.09 }, { rotate: `${press.get() * 10}deg` }],
  }));

  // In the browser, while the on-screen keyboard is up, the bar steps aside: Android's resized layout would otherwise
  // carry it on top of the keyboard, taking the room of the field being typed in (the phones keep it under the keyboard).
  const keyboard = useWebKeyboard();
  const stepAside = useStepAside(keyboard.open);
  const jasmine = useJasmine();
  if (jasmine) return <Animated.View style={[stepAside.motion,stepAside.collapsed && hiddenBar]} pointerEvents={stepAside.away ? "none" : "auto"}>
    <JasmineBar mode={mode} swipeEnabled={swipeEnabled} active={current >= 2 ? current + 1 : current} items={[
      { icon:"home", label:tabLabels.home, disabled, onPress:homeTap ?? (()=>select("home")) },
      { icon:"box", label:tabLabels.products, disabled, onPress:()=>select("products") },
      { icon:"add", label:"طلب جديد", spoken:"إنشاء طلب جديد", disabled:orderDisabled, onPress:()=>{feedback();newOrder();} },
      { icon:"order", label:tabLabels.orders, disabled, alert:attention, onPress:()=>select("orders") },
      { icon:"account", label:tabLabels.account, disabled, onPress:()=>select("account") },
    ]}/>
  </Animated.View>;
  return (
    <Animated.View style={[styles.container, gallery && {paddingHorizontal:0,paddingBottom:0}, stepAside.motion, stepAside.collapsed && hiddenBar]} pointerEvents={stepAside.away ? "none" : "auto"}>
      <View ref={dock} testID="bottom-navigation" style={[styles.dock, gallery && {maxWidth:990}, mode === "compact" && styles.compactDock, swipeSurface]} {...swipe.panHandlers} onLayout={({ nativeEvent }) => {
        const { width, height } = nativeEvent.layout;
        setLayout((value) => value.width === width && value.height === height ? value : { width, height });
        // «متحرّك وتفاعلي»: list icons behind the bar are not seen (the catalogue's placeholders measure against it).
        if (animatedIcons) dock.current?.measureInWindow((_x, top) => tabBarTop.set(top));
      }}>
        {layout.width > 0 && layout.height > 0 && (
          <>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              {mode !== "compact" && <Svg width={layout.width} height={layout.height}>
                {mode === "curve" ? <AnimatedPath testID="bottom-navigation-outline" animatedProps={outline} fill={color.heroFrom} /> : <Path d={gallery ? collectionOutline(layout.width, layout.height) : trayOutline(layout.width, layout.height)} fill={color.heroFrom} />}
              </Svg> }
            </View>
            <Animated.View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.marker, gallery && {backgroundColor:"rgba(255,255,255,0.10)",top:short?15:21}, mode === "curve" && styles.circleMarker, mode === "compact" && styles.shortMarker, marker]}>
              {mode === "curve" && <><BrandIcon name="tab" tab={markerTab} active play={tabPlay(tabMotion, markerTab)} fresh size={23} strokeWidth={2.25} color={color.heroFrom}
                classic={{ draw: () => <ActiveIcon size={23} strokeWidth={2.25} color={color.heroFrom} /> }} />
                {selected === "orders" && attention && <View style={styles.dot} />}</>}
            </Animated.View>
          </>
        )}
        <View accessibilityRole="tablist" style={[styles.tabRow, gallery && {paddingBottom:2,paddingTop:short?16:22}, mode === "compact" && styles.compactRow]}>
          {tabs.map(({ key, Icon }, index) => (
            <Fragment key={key}>
              {index === 2 && <View style={styles.gap} />}
              <NavTab gallery={gallery} name={key} play={tabPlay(tabMotion, key)} wait={key === selected ? travel.wait : 0} pill={!gallery && animatedIcons && layout.width > 0 ? pill : null}
                center={navigationCenter(layout.width, index)} Icon={Icon} label={tabLabels[key]} active={key === selected} disabled={disabled}
                floating={mode === "curve"} attention={key === "orders" && attention} onPress={() => { if (key === "home" && homeTap) { if (clickGuard.allows(key)) homeTap(); } else pressTab(key); }} onPressIn={() => clickGuard.pressIn(key)}
                  /* The browser (a 320 px page, a zoomed page) fits the labels to the cell; the phones keep theirs. */
                  cell={Platform.OS === "web" ? cell : undefined} />
            </Fragment>
          ))}
        </View>
        <View pointerEvents="box-none" style={[styles.actionSlot, mode === "compact" && styles.compactAction]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إنشاء طلب جديد"
            accessibilityState={{ disabled: orderDisabled }}
            disabled={orderDisabled}
            onPressIn={() => { if (animatedIcons) orderPress.down(press); else press.set(timing(1, 100)); }}
            onPressOut={() => { if (animatedIcons) orderPress.up(press, rebound, turn); else press.set(timing(0, 210)); }}
            onPress={() => { feedback(); newOrder(); }}
            style={[styles.action, gallery && {gap:0,paddingTop:1}, mode === "compact" && styles.compactActionBody, orderDisabled && styles.pressed]}
          >
            <Animated.View style={[styles.actionCircle, gallery && {width:56,height:56,borderRadius:28,borderWidth:4,borderColor:color.ivory,backgroundColor:color.gold}, mode === "compact" && styles.smallCircle, actionMotion]}>
              {gallery && theme === "nature" && <LinearGradient pointerEvents="none" colors={["#ffdf95","#dfa94f"]} start={{x:0,y:0}} end={{x:1,y:1}} style={[StyleSheet.absoluteFill,{borderRadius:24}]} />}
              <View pointerEvents="none" style={{zIndex:1}}>{animatedIcons ? <OrderPlusGlyph size={gallery?24:28} color={inkOnAccent} turn={turn} /> : <Plus size={gallery?24:28} strokeWidth={gallery?2:2.35} color={inkOnAccent} />}</View>
            </Animated.View>
            <Txt kind="caption" tone="onHero" numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.actionLabel, gallery && {color:color.heroAccent}, { fontSize: gallery ? 12 : labelSize, lineHeight: Math.round(labelSize * 1.5) }, mode === "compact" && styles.compactActionLabel]}>طلب جديد</Txt>
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}

const hiddenBar = { display: "none" } as const;
const ASIDE_MS = 150;
const BACK_MS = 220;
// Wait for the keyboard to have gone before the bar comes back, so it never rides up on a closing keyboard.
const BACK_AFTER_MS = 120;

/**
 * The bar stepping aside for the web's on-screen keyboard: it slides down a little and fades (150 ms), then gives its
 * room to the screen; after the keyboard has gone it takes its room back and rises in (220 ms). Reduced motion: at once.
 * The phones never see the keyboard here (useWebKeyboard stays closed), so nothing moves there.
 */
function useStepAside(open: boolean) {
  const reduced = useReducedMotionSetting();
  const away = useSharedValue(0);
  const [collapsed, setCollapsed] = useState(false);
  const [aside, setAside] = useState(false);
  useEffect(() => {
    if (open) {
      // The step aside follows the web's on-screen keyboard (outside React) and its own timers.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAside(true);
      away.set(withTiming(1, { duration: reduced ? 0 : ASIDE_MS, easing: EASE_OUT }));
      const timer = setTimeout(() => setCollapsed(true), reduced ? 0 : ASIDE_MS);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      setCollapsed(false);
      setAside(false);
      away.set(withTiming(0, { duration: reduced ? 0 : BACK_MS, easing: EASE_OUT }));
    }, reduced ? 0 : BACK_AFTER_MS);
    return () => clearTimeout(timer);
  }, [open, reduced, away]);
  const motion = useAnimatedStyle(() => ({ opacity: 1 - away.get(), transform: [{ translateY: away.get() * 28 }] }));
  return { motion, collapsed, away: aside };
}

const useStyles = themedStyles((color) => StyleSheet.create({
  container: { alignItems: "center", paddingHorizontal: space.md, paddingBottom: space.sm },
  dock: { width: "100%", maxWidth: 620, direction: "ltr" },
  compactDock: { backgroundColor: color.heroFrom, borderRadius: radius.lg },
  compactRow: { paddingTop: 4 },
  shortMarker: { top: 4 },
  circleMarker: { height: markerWidth, width: markerWidth, borderRadius: markerWidth / 2, top: trayTop - markerWidth / 2, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: color.onHero },
  hiddenIcon: { opacity: 0 },
  compactActionBody: { gap: 0 },
  compactActionLabel: { fontSize: 12, lineHeight: 18 },
  compactAction: { top: 3 },
  smallCircle: { width: 38, height: 38, borderRadius: 19 },
  tabRow: { flexDirection: "row-reverse", paddingTop: trayTop + 5 },
  gap: { width: actionWidth },
  tab: { flex: 1, minWidth: 0, minHeight: touch + 11, alignItems: "center", paddingBottom: space.sm, paddingHorizontal: 2, gap: 1 },
  pressed: { opacity: 0.6 },
  marker: { position: "absolute", top: trayTop + 5, left: 0, width: markerWidth, height: markerHeight, borderRadius: radius.pill, backgroundColor: color.heroMuted },
  iconFrame: { width: markerWidth, height: markerHeight, alignItems: "center", justifyContent: "center" },
  inkWindow: { position: "absolute", top: 0, left: 0, width: markerWidth, height: markerHeight, borderRadius: radius.pill, overflow: "hidden" },
  inkLayer: { width: markerWidth, height: markerHeight, alignItems: "center", justifyContent: "center" },
  label: { textAlign: "center", color: color.heroMuted },
  activeLabel: { fontFamily: font.bold, color: color.onHero },
  dot: { position: "absolute", top: 2, right: 7, width: 7, height: 7, borderRadius: 4, backgroundColor: color.gold },
  actionSlot: { position: "absolute", top: 0, bottom: 0, left: "50%", width: actionWidth, marginLeft: -actionWidth / 2 },
  action: { alignItems: "center", minHeight: touch, gap: 6 },
  actionCircle: { ...shadow.card, width: actionSize, height: actionSize, borderRadius: actionSize / 2, alignItems: "center", justifyContent: "center", backgroundColor: color.gold, borderWidth: 1, borderColor: color.goldSoft },
  actionLabel: { textAlign: "center", fontFamily: font.bold },
}));
