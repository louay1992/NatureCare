// The place picker (owner, 3 December 2026). About twenty governorates and two hundred areas, so one sheet,
// «أين يصل الطلب؟», chooses both. Search comes first: every area, forgiving how Arabic is typed, each result named with
// its governorate, and one tap fills both fields. Then suggestions that are offered and never applied (the customer's
// area, her recent areas), then the governorates as tiles. A tile flies up to become the header pill while its areas
// arrive from the left (forward in RTL), grouped by first letter when there are more than twelve.
// Choosing an area plays «غرس الدبوس»: a gold pin drops into the row and digs in, the brand colour spreads from it across
// the row in reading direction, a ✓ is drawn, the sheet goes down and the value lands in its field. Every step stays
// under 300 ms because the choice is made many times a day; reduced motion keeps crossfades and the ✓ only. Nothing is
// chosen for her: an empty order shows «اختاري المحافظة» and «اختاري المنطقة». The sheet follows the finger from its
// header and closes when pulled down: by where the release would carry it (sheet.ts), so a quick flick closes from a
// short pull, a slow one must pass half the panel, and a pull that ends moving back up stays. Pulled up, it gives with
// the rubber band (sheetDrag.ts); let go short of closing, it comes home at its own speed with no bounce.
import React, { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Animated, Easing, Keyboard, Modal, PanResponder, Platform, Pressable, ScrollView, SectionList, Text, TextInput, View, useWindowDimensions,
  type GestureResponderEvent, type LayoutRectangle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { landRun } from "./readableFade";
import { isLight, withAlpha } from "./color";
import type { HapticHandler } from "./haptics";
import { Chevron, T, rtlRow, touch, useType } from "./internal";
import { useLayerBack } from "./layerBack";
import { duration, ease, native } from "./motion";
import { sheetExit, sheetRelease } from "./sheet";
import { grabbedOffset, pullSpeed, sheetPull } from "./sheetDrag";
import { releaseVelocity, type PointerSample } from "./toss";
import { areaCountLabel, groupByLetter, placeSuggestions, provinceCountLabel, resultsLabel, searchPlaces, sortPlaces,
  type PlaceArea, type PlaceProvince, type PlaceSuggestion } from "./place";
import { useReduceMotion, useUITheme } from "./theme";
import { KeyboardRoom } from "./KeyboardRoom";
import { ToastLayer } from "./Toast";
import { dragSurface } from "./webTouch";

export type PlaceLabels = {
  province: string; area: string; chooseProvince: string; chooseArea: string; title: string;
  search: string; searchIn: (province: string) => string; suggestions: string; provinces: string;
  /** Words addressed to the reader, so an app that speaks to a man (the customer store) can pass its own. */
  noAreasBody: string; moreLetters: string; tryAnother: string; tryAnotherOrBrowse: string;
};
const defaultLabels: PlaceLabels = {
  province: "المحافظة", area: "المنطقة", chooseProvince: "اختاري المحافظة", chooseArea: "اختاري المنطقة", title: "أين يصل الطلب؟",
  search: "ابحثي عن منطقة أو محافظة", suggestions: "اقتراحات", provinces: "المحافظات",
  // A long name would be cut mid-word in the field; it is already in the header pill just below.
  searchIn: (name) => name.length > 20 ? "ابحثي في مناطق هذه المحافظة" : `ابحثي في مناطق ${name}`,
  noAreasBody: "أعيدي المحاولة لاحقاً،\nأو تواصلي مع الدعم.", moreLetters: "اكتبي حروفاً أكثر لعرض البقية.",
  tryAnother: "جرّبي اسماً آخر.", tryAnotherOrBrowse: "جرّبي اسماً آخر أو تصفّحي المحافظات.",
};
/** What the sheet says when the catalogue holds no delivery area at all (the console has not added any yet). */
const NO_AREAS_TITLE = "لم تُضف مناطق التوصيل بعد";
export type PlacePickerProps = {
  provinces: readonly PlaceProvince[];
  areas: readonly PlaceArea[];
  province: string;
  area: string;
  /** Called once the sheet has gone down, with both the governorate and the area. */
  onChange: (province: string, area: string) => void;
  /** The moment an area is chosen, while the sheet still covers the form: clear the form's errors here, so the sheet goes
   * down onto a calm form and the values land where they stay (not on a form still saying «اختاري…» that then jumps). */
  onPicking?: () => void;
  suggestions?: readonly PlaceSuggestion[];
  labels?: Partial<PlaceLabels>;
  provinceError?: string;
  areaError?: string;
  onHaptic?: HapticHandler;
  /** The system navigation bar's height (the app's safe-area inset), kept clear under the list. */
  bottomInset?: number;
  /** Before the sheet opens (the keyboard is put away already): a form folding its header, for example. */
  onOpen?: () => void;
  /** Opens the sheet from code: a form's «تم» pointing at the first field still empty. */
  ref?: React.Ref<PlacePickerHandle>;
  testID?: string;
};
export type PlacePickerHandle = { open: (at?: "province" | "area") => void };

/** «غرس الدبوس» in ms: the row's moment, then the sheet's exit, then the value landing in its field. */
export const placeTiming = { plant: 480, close: duration.exit, land: 220, landStagger: 60 } as const;
const PIN = "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0";
const abs = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

function Glyph({ size = 20, color, weight = 2, children }: { size?: number; color: string; weight?: number; children: ReactNode }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">{children}</Svg>;
}
const PinOutline = ({ size = 20, color }: { size?: number; color: string }) => <Glyph size={size} color={color}><Path d={PIN} /><Circle cx={12} cy={10} r={3} /></Glyph>;
const PinSolid = ({ size = 24, body, dot }: { size?: number; body: string; dot: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={PIN} fill={body} stroke={body} strokeWidth={1.2} /><Circle cx={12} cy={10} r={3.2} fill={dot} /></Svg>
);
const SearchGlyph = ({ color }: { color: string }) => <Glyph color={color}><Path d="m21 21-4.34-4.34" /><Circle cx={11} cy={11} r={8} /></Glyph>;
const CloseGlyph = ({ color, size = 22 }: { color: string; size?: number }) => <Glyph color={color} size={size} weight={2.2}><Path d="M18 6 6 18" /><Path d="m6 6 12 12" /></Glyph>;
const DownGlyph = ({ color }: { color: string }) => <Glyph color={color} size={19}><Path d="m6 9 6 6 6-6" /></Glyph>;
// Points to the right: in right-to-left, the way back.
const BackGlyph = ({ color }: { color: string }) => <Glyph color={color} weight={2.4}><Path d="m9 18 6-6-6-6" /></Glyph>;
const CheckGlyph = ({ color, size = 22 }: { color: string; size?: number }) => <Glyph color={color} size={size} weight={2.6}><Path d="M20 6 9 17l-5-5" /></Glyph>;
const UserGlyph = ({ color }: { color: string }) => <Glyph color={color} size={14} weight={2.2}><Path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><Circle cx={12} cy={7} r={4} /></Glyph>;
const HistoryGlyph = ({ color }: { color: string }) => (
  <Glyph color={color} size={14} weight={2.2}><Path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><Path d="M3 3v5h5" /><Path d="M12 7v5l4 2" /></Glyph>
);

/** The pin and the dot that read on the brand fill: gold on a deep fill, the fill's own ink on a light one (night theme). */
function usePinColors() {
  const theme = useUITheme();
  const fill = theme.brandFill ?? theme.brand;
  const light = isLight(fill);
  return { fill, pin: light ? theme.onBrand : theme.gold, dot: light ? fill : theme.heroFrom };
}

export function PlacePicker({ provinces, areas, province, area, onChange, onPicking, suggestions = [], labels, provinceError, areaError, onHaptic, bottomInset = 0,
  onOpen, ref, testID }: PlacePickerProps) {
  const words = { ...defaultLabels, ...labels };
  const [open, setOpen] = useState<{ start?: string } | null>(null);
  const flat = !provinces.length;
  const provinceName = provinces.find((p) => p.id === province)?.name ?? "";
  const areaName = areas.find((a) => a.id === area)?.name ?? "";
  // The governorate field opens on every governorate; the area field inside the chosen one.
  const show = (at: "province" | "area") => { Keyboard.dismiss(); onOpen?.(); setOpen({ start: at === "area" && provinceName ? province : undefined }); };
  useImperativeHandle(ref, () => ({ open: (at = "province") => show(at) }));
  return (
    <View style={{ gap: 14 }} testID={testID}>
      {!flat && <PlaceField label={words.province} placeholder={words.chooseProvince} value={provinceName} error={provinceError} delay={0}
        onPress={() => show("province")} />}
      <PlaceField area label={words.area} placeholder={words.chooseArea} value={areaName} error={areaError} delay={flat ? 0 : placeTiming.landStagger}
        onPress={() => show("area")} />
      {open && <PlaceSheet provinces={provinces} areas={areas} province={province} area={area} suggestions={suggestions} words={words} start={open.start}
        bottomInset={bottomInset} onHaptic={onHaptic} onClose={() => setOpen(null)} onPicking={onPicking} onPick={onChange} />}
    </View>
  );
}

function PlaceField({ label, placeholder, value, error, onPress, delay, area = false }: {
  label: string; placeholder: string; value: string; error?: string; onPress: () => void; delay: number; area?: boolean;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const land = useRef(new Animated.Value(value ? 1 : 0)).current;
  const flash = useRef(new Animated.Value(0)).current;
  const last = useRef(value);
  useEffect(() => {
    if (value === last.current) return;
    last.current = value;
    land.stopAnimation(); flash.stopAnimation();
    if (!value || reduced) { land.setValue(value ? 1 : 0); flash.setValue(0); return; }
    land.setValue(0);
    return landRun(Animated.parallel([
      Animated.timing(land, { toValue: 1, duration: placeTiming.land, delay, easing: ease.out, useNativeDriver: native }),
      Animated.sequence([Animated.delay(delay), Animated.timing(flash, { toValue: 1, duration: 110, easing: ease.out, useNativeDriver: native }),
        Animated.timing(flash, { toValue: 0, duration: 320, easing: ease.out, useNativeDriver: native })]),
    ]), () => { land.setValue(1); flash.setValue(0); }, delay + 430);
  }, [value, reduced, delay, land, flash]);
  const edge = error ? theme.danger : theme.fieldLine ?? theme.inkSoft;
  return (
    <View style={{ gap: 4 }}>
      <T size={13} color={theme.inkSoft}>{label}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={placeholder} accessibilityValue={{ text: value || placeholder }} onPress={onPress}
        style={({ pressed }) => [{ ...rtlRow, minHeight: touch + 12, paddingHorizontal: 14, gap: 8, borderWidth: 1, borderColor: edge, borderRadius: theme.radius.md,
          backgroundColor: theme.surface }, pressed && { opacity: 0.65 }]}>
        <Animated.View pointerEvents="none" style={{ position: "absolute", top: -1, right: -1, bottom: -1, left: -1, borderRadius: theme.radius.md, borderWidth: 2,
          borderColor: theme.brand, opacity: flash }} />
        {area && <View style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}>
          <Animated.View style={{ position: "absolute", opacity: land.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}><PinOutline color={theme.inkSoft} /></Animated.View>
          <Animated.View style={{ position: "absolute", opacity: land, transform: [{ translateY: land.interpolate({ inputRange: [0, 0.6, 1], outputRange: [-10, 2, 0] }) }] }}>
            <PinSolid body={theme.gold} dot={theme.heroFrom} />
          </Animated.View>
        </View>}
        <View style={{ flex: 1, minWidth: 0, paddingVertical: 10 }}>
          {value
            ? <Animated.View style={{ opacity: land, transform: [{ translateY: land.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) }] }}><T size={16} bold numberOfLines={1}>{value}</T></Animated.View>
            : <T size={16} color={theme.inkSoft} numberOfLines={1}>{placeholder}</T>}
        </View>
        <DownGlyph color={theme.inkSoft} />
      </Pressable>
      {!!error && <T size={13} color={theme.danger} accessibilityLiveRegion="polite">{error}</T>}
    </View>
  );
}

// When a touch event happened (ms): the platform's own stamp, so the moves and the lift share one clock.
// The way home after a pull let go short of closing: a critically damped spring (no bounce, the quickest settle without
// passing the open position), carrying the panel's speed.
const HOME_STIFFNESS = 300;
const home = { stiffness: HOME_STIFFNESS, damping: 2 * Math.sqrt(HOME_STIFFNESS), mass: 1 } as const;
/** When that spring is over even from the foot of a tall panel (under a thousandth of a dp away): its end is not waited for
 *  past this. */
const HOME_MS = 1100;

const stampOf = (e: GestureResponderEvent) => {
  const t = e.nativeEvent.timestamp;
  return typeof t === "number" && t > 0 ? t : Date.now();
};

type Pane = { kind: "home" } | { kind: "province"; id: string } | { kind: "search"; query: string; scope?: string };
type Move = "forward" | "back" | "fade";
type Flight = { id: string; name: string; from: LayoutRectangle; panel: number; nameTop?: number; to?: LayoutRectangle };
const paneKey = (pane: Pane) => pane.kind === "province" ? "p:" + pane.id : pane.kind;

function PlaceSheet({ provinces, areas, province, area, suggestions, words, start, bottomInset, onHaptic, onClose, onPicking, onPick }: {
  provinces: readonly PlaceProvince[]; areas: readonly PlaceArea[]; province: string; area: string; suggestions: readonly PlaceSuggestion[]; words: PlaceLabels;
  start?: string; bottomInset: number; onHaptic?: HapticHandler; onClose: () => void; onPicking?: () => void; onPick: (province: string, area: string) => void;
}) {
  const theme = useUITheme();
  const { px } = useType();
  const reduced = useReduceMotion();
  const { height } = useWindowDimensions();
  const { fill } = usePinColors();
  const flat = !provinces.length;
  // No delivery area at all yet: the sheet says so and offers the way back, without a search over nothing.
  const noAreas = !areas.length;
  const sorted = useMemo(() => sortPlaces(provinces), [provinces]);
  const byProvince = useMemo(() => {
    const map = new Map<string, PlaceArea[]>();
    for (const a of areas) if (a.province_id) map.set(a.province_id, [...(map.get(a.province_id) ?? []), a]);
    return map;
  }, [areas]);
  const counts = useMemo(() => new Map([...byProvince].map(([id, list]) => [id, list.length])), [byProvince]);
  const offered = useMemo(() => placeSuggestions(suggestions, areas), [suggestions, areas]);
  const [mode, setMode] = useState<Pane>(start && !flat && !noAreas ? { kind: "province", id: start } : { kind: "home" });
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [planting, setPlanting] = useState<string | null>(null);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [leaving, setLeaving] = useState<{ pane: Pane; move: Move } | null>(null);
  const [move, setMove] = useState<Move>("fade");
  const [bodyTop, setBodyTop] = useState(0);
  // `show` is the sheet's presence (the scrim, and the fade under reduced motion); `rise` is the panel's own way up from
  // the bottom edge and back. They move together, except when she pulls the sheet away: the panel then leaves with her
  // drag alone (`drag`), and a `rise` going down at the same time would add its own speed to hers.
  const show = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const swap = useRef(new Animated.Value(1)).current;
  const fly = useRef(new Animated.Value(0)).current;
  const panel = useRef<React.ComponentRef<typeof View>>(null);
  const tiles = useRef(new Map<string, React.ComponentRef<typeof View>>());
  // Where each tile's name sits (a long one takes two lines), so the flying name starts on its first line.
  const nameTops = useRef(new Map<string, number>());
  const closing = useRef(false);
  // The panel's measured height, for the release decision and the gesture close (0 until its first layout). A ref, so
  // the memoised responder below always reads the current one.
  const panelHeight = useRef(0);
  // Before the first layout, the panel's own "92%" of the window. A ref too: as a dependency of the responder's memo,
  // a window that changes size mid-drag (rotation, split screen, a foldable) would make a new responder whose gesture
  // was never granted, its dy counting from 0 again.
  const fallbackHeight = useRef(height * 0.92);
  useEffect(() => { fallbackHeight.current = height * 0.92; }, [height]);
  // Where the panel was when her finger took it (null until the UI thread has said: a native value is read back
  // asynchronously), which grab that answer belongs to, and her finger's recent positions for its speed on release.
  const grabbed = useRef<number | null>(0);
  const grabs = useRef(0);
  const moving = useRef(false);
  const springs = useRef(0);
  const trail = useRef<PointerSample[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)); };
  const scope = mode.kind === "province" ? mode.id : undefined;
  const pane: Pane = query.trim() ? { kind: "search", query, scope } : mode;

  useEffect(() => {
    const open = { toValue: 1, duration: reduced ? 150 : duration.screen, easing: ease.drawer, useNativeDriver: native };
    // Open for good even if its animation never reports; a sheet already on its way down is left to go.
    const settle = landRun(Animated.parallel([Animated.timing(show, open), Animated.timing(rise, open)]),
      () => { if (!closing.current) { show.setValue(1); rise.setValue(1); } }, open.duration);
    const pending = timers.current;
    return () => { pending.forEach(clearTimeout); settle(); };
  }, [show, rise, reduced]);

  // `release` comes only from a drag let go to close: where the panel was (dp) and how fast her finger was moving down
  // (dp per ms). The panel then leaves with `drag` alone, along the curve sheetExit plans: it starts at her speed, so
  // nothing jumps at the hand-off, and a hard flick goes sooner than a slow pull (which gathers speed over 260 ms at
  // most). `rise` stays put meanwhile, so no second motion adds to hers, the scrim fades along the same curve, and the
  // sheet is unmounted when the panel is gone, not after a fixed time. Reduced motion keeps the fade alone, with the
  // panel left where she let go. ✕, the scrim, Back and a pick pass no release and close as before.
  const close = (after?: () => void, release?: { offset: number; velocity: number }) => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    let done = false;
    const finish = () => { if (done) return; done = true; after?.(); onClose(); };
    if (release && !reduced) {
      const height = panelHeight.current || fallbackHeight.current;
      const exit = sheetExit({ ...release, height });
      const curve = (x: number) => exit.start * x + (1 - exit.start) * x * x;
      later(finish, exit.duration + 160);
      drag.stopAnimation();
      Animated.timing(drag, { toValue: height, duration: exit.duration, easing: curve, useNativeDriver: native }).start(finish);
      Animated.timing(show, { toValue: 0, duration: exit.duration, easing: curve, useNativeDriver: native }).start();
      return;
    }
    later(finish, (reduced ? 150 : placeTiming.close) + 160);
    const away = { toValue: 0, duration: reduced ? 150 : placeTiming.close, easing: ease.out, useNativeDriver: native };
    Animated.timing(rise, away).start();
    Animated.timing(show, away).start(finish);
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  const pan = useMemo(() => {
    const note = (e: GestureResponderEvent) => {
      trail.current.push({ t: stampOf(e), x: 0, y: e.nativeEvent.pageY });
      if (trail.current.length > 16) trail.current.shift();
    };
    // Until the caught position has come back (a frame at most), the release counts from the open position.
    const at = (g: { dy: number }) => sheetPull({ grabbed: grabbed.current ?? 0, dy: g.dy });
    // While the panel springs home, a touch on the handle stops it where it is (a scroll view in motion): the responder
    // takes the touch start, not only a move past the slop, or the spring would carry the panel on under a held finger
    // and the grab would start from wherever it had got to.
    const goHome = (velocity: number) => {
      const run = ++springs.current;
      moving.current = true;
      // The panel is home and her touches reach the page again, even if the spring's end is never told. A grab counts as
      // a new run, so this one then does nothing.
      landRun(Animated.spring(drag, { toValue: 0, velocity, ...home, useNativeDriver: native }), () => {
        if (springs.current !== run) return;
        drag.setValue(0);
        moving.current = false;
      }, HOME_MS);
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => moving.current && !closing.current,
      onStartShouldSetPanResponder: () => moving.current && !closing.current,
      // A sheet already on its way down is not caught: a release then would spring the panel back against the close.
      onMoveShouldSetPanResponder: (_, g) => !closing.current && Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      // Caught mid-spring, it stops where it is and follows the finger from there: the moves count from the position it
      // was caught at (sheetPull), not from the open position, or a sheet caught at 150 dp would jump up to the pull. A
      // panel caught above the open position (in the rubber band) is taken where it is drawn (grabbedOffset).
      onPanResponderGrant: (e) => {
        trail.current = [];
        note(e);
        grabbed.current = null;
        springs.current += 1;
        moving.current = false;
        const grab = ++grabs.current;
        drag.stopAnimation((value) => { if (grabs.current === grab) grabbed.current = grabbedOffset(value); });
      },
      // Down follows the finger one to one; up gives a little and comes back. No move is drawn before the caught
      // position is known: drawn from 0, the panel would flash to the top for a frame.
      onPanResponderMove: (e, g) => {
        note(e);
        if (grabbed.current !== null) drag.setValue(at(g).translate);
      },
      // Decided by where the release would carry the panel (sheetRelease), not by a fixed distance or speed. The speed is
      // her finger's over its last moments (releaseVelocity), not PanResponder's `vy`: that one is the last two moves
      // only (one 8-16 ms step, so a 3 dp jitter reads as a fling) and is not updated on lift, so a pull that stopped
      // before she let go would still carry its old speed. A finger that stopped lets go with none. The way back starts
      // at the panel's own speed: the finger's below the open position, the rubber band's share of it above (pullSpeed;
      // dp per ms here, dp per second for the spring).
      onPanResponderRelease: (e, g) => {
        const { offset } = at(g);
        const velocity = releaseVelocity(trail.current, stampOf(e)).y / 1000;
        if (sheetRelease({ offset: Math.max(0, offset), velocity, height: panelHeight.current || fallbackHeight.current }) === "close") {
          closeRef.current(undefined, { offset, velocity });
          return;
        }
        // Home critically damped (nothing was thrown toward home), starting at the panel's own speed.
        goHome(pullSpeed(offset, velocity) * 1000);
      },
      // Another view took the touch: its last speed is not hers to keep, so the panel comes back from rest.
      onPanResponderTerminate: () => goHome(0),
    });
  }, [drag]);

  // The swap runs once both panes are mounted: unmounting the old pane leaves `swap` with no view for a moment, and a
  // value without views stops its animation (AnimatedValue.__detach), which would leave the old pane on screen.
  const [swaps, setSwaps] = useState(0);
  const startSwap = (from: Pane, kind: Move) => {
    swap.stopAnimation();
    swap.setValue(0);
    setLeaving({ pane: from, move: kind });
    setMove(kind);
    setSwaps((n) => n + 1);
  };
  useEffect(() => {
    if (!swaps) return;
    const run = Animated.timing(swap, { toValue: 1, duration: reduced ? 150 : 260, easing: ease.out, useNativeDriver: native });
    return landRun(run, () => { swap.setValue(1); setLeaving(null); }, 260);
  }, [swaps, swap, reduced]);
  const type = (text: string) => {
    if (planting) return;
    if (!!text.trim() !== !!query.trim()) startSwap(pane, "fade");
    setQuery(text);
  };
  const openProvince = (id: string, name: string) => {
    if (planting) return;
    onHaptic?.("selection");
    const go = () => { startSwap(pane, "forward"); setQuery(""); setMode({ kind: "province", id }); };
    const tile = tiles.current.get(id);
    if (reduced || pane.kind !== "home" || !tile || !panel.current) { go(); return; }
    // The tile becomes the header pill: measured now, flown once the pill has its place.
    tile.measureInWindow((x: number, y: number, w: number, h: number) => panel.current?.measureInWindow((px0: number, py0: number, pw: number) => {
      setFlight({ id, name, from: { x: x - px0, y: y - py0, width: w, height: h }, panel: pw, nameTop: nameTops.current.get(id) });
      go();
    }));
  };
  const landPill = (layout: LayoutRectangle) => {
    if (!flight || flight.to) return;
    setFlight({ ...flight, to: { ...layout, y: layout.y + bodyTop } });
    fly.setValue(0);
    // The name in the bar and its back button wait for the pill: they come even if its end is never told.
    landRun(Animated.timing(fly, { toValue: 1, duration: 300, easing: ease.out, useNativeDriver: native }), () => setFlight(null), 300);
  };
  const back = () => {
    if (planting || closing.current) return;
    if (query) { type(""); return; }
    if (mode.kind === "province") { startSwap(pane, "back"); setMode({ kind: "home" }); return; }
    close();
  };
  const pick = (chosen: PlaceArea) => {
    if (planting || closing.current) return;
    setPlanting(chosen.id);
    onPicking?.();
    later(() => onHaptic?.("light"), reduced ? 0 : 160);
    later(() => close(() => onPick(chosen.province_id ?? "", chosen.id)), reduced ? 240 : placeTiming.plant);
  };
  // One callback for every row, so a row re-renders only when its own state changes (rows are memoised).
  const pickNow = useRef(pick);
  pickNow.current = pick;
  const choose = useCallback((chosen: PlaceArea) => pickNow.current(chosen), []);
  // «تصفّح المحافظات» from an empty result: back to the governorates, from inside one too.
  const browse = () => {
    if (flat || mode.kind !== "province") { type(""); return; }
    startSwap(pane, "back");
    setQuery("");
    setMode({ kind: "home" });
  };

  const renderPane = (shown: Pane, live: boolean) => {
    if (shown.kind === "search") return <SearchPane query={shown.query} scope={shown.scope} provinces={provinces} areas={areas} area={area} planting={live ? planting : null}
      bottomInset={bottomInset} onArea={choose} onProvince={openProvince} onClear={browse} canBrowse={!flat} words={words} />;
    if (shown.kind === "province") {
      const name = provinces.find((p) => p.id === shown.id)?.name ?? "";
      const list = byProvince.get(shown.id) ?? [];
      return (
        <View style={{ flex: 1 }}>
          {/* The pill gives way to the count: a long governorate name ends in «…» on one line, the count keeps its size. */}
          <View style={{ ...rtlRow, justifyContent: "space-between", paddingHorizontal: 16, minHeight: 48, gap: 12 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`رجوع إلى المحافظات، ${name}`} onPress={back} disabled={!live} hitSlop={4}
              onLayout={live ? (e) => landPill(e.nativeEvent.layout) : undefined}
              style={({ pressed }) => ({ ...rtlRow, flexShrink: 1, minWidth: 0, minHeight: 40, borderRadius: 20, backgroundColor: fill, paddingRight: 10, paddingLeft: 16, gap: 4,
                opacity: live && flight ? 0 : pressed ? 0.8 : 1 })}>
              <View style={{ flexShrink: 0 }}><BackGlyph color={theme.onBrand} /></View>
              <T size={16} bold color={theme.onBrand} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</T>
            </Pressable>
            <T size={13} color={theme.inkSoft} numberOfLines={1} style={{ flexShrink: 0 }}>{areaCountLabel(list.length)}</T>
          </View>
          <AreaList list={list} area={area} planting={live ? planting : null} onPick={choose} bottomInset={bottomInset}
            empty={<T size={15} color={theme.inkSoft} center style={{ paddingVertical: 24 }}>لا توجد مناطق في هذه المحافظة بعد.</T>} />
        </View>
      );
    }
    if (noAreas) return <NoAreas body={words.noAreasBody} onClose={() => close()} />;
    const ideas = !!offered.length && <View style={{ gap: 8 }}>
      <Caption>{words.suggestions}</Caption>
      <Suggestions list={offered} areas={areas} provinces={provinces} planting={live ? planting : null} onPick={choose} />
    </View>;
    if (flat) return <AreaList list={areas} area={area} planting={live ? planting : null} onPick={choose} bottomInset={bottomInset} header={ideas || undefined} />;
    return (
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 24 + bottomInset, gap: 8 }}>
        {ideas}
        <>
          <Caption end={provinceCountLabel(sorted.length)}>{words.provinces}</Caption>
          <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, paddingHorizontal: 16 }}>
            {sorted.map((p) => {
              const count = counts.get(p.id) ?? 0;
              const chosen = p.id === province;
              return (
                <Pressable key={p.id} ref={(node) => { if (node) tiles.current.set(p.id, node); else tiles.current.delete(p.id); }}
                  accessibilityRole="button" accessibilityLabel={p.name} accessibilityHint={areaCountLabel(count)} accessibilityState={{ selected: chosen }} aria-selected={chosen}
                  disabled={!live} onPress={() => openProvince(p.id, p.name)}
                  style={({ pressed }) => [{ flexBasis: "46%", flexGrow: 1, minHeight: 62, borderRadius: theme.radius.md, borderWidth: 1,
                    borderColor: chosen ? theme.brand : theme.line, backgroundColor: chosen ? theme.brandSoft : theme.surface,
                    paddingVertical: 8, paddingRight: 14, paddingLeft: 30, justifyContent: "center" },
                    pressed && { transform: [{ scale: 0.97 }] }, flight?.id === p.id && { opacity: 0 }]}>
                  <T size={16} bold numberOfLines={2} onLayout={(e) => nameTops.current.set(p.id, e.nativeEvent.layout.y)}>{p.name}</T>
                  <T size={12.5} color={theme.inkSoft}>{areaCountLabel(count)}</T>
                  <View style={{ position: "absolute", left: 8, top: 0, bottom: 0, justifyContent: "center", opacity: 0.7 }}><Chevron color={theme.inkSoft} /></View>
                </Pressable>
              );
            })}
          </View>
        </>
      </ScrollView>
    );
  };

  const moveX = (kind: Move, entering: boolean) => {
    if (reduced || kind === "fade") return 0;
    const forward = kind === "forward";
    return entering ? (forward ? -48 : 48) : (forward ? 48 : -48);
  };
  const enterStyle = { opacity: swap, transform: [
    { translateX: swap.interpolate({ inputRange: [0, 1], outputRange: [moveX(move, true), 0] }) },
    { translateY: swap.interpolate({ inputRange: [0, 1], outputRange: [move === "fade" && !reduced ? 8 : 0, 0] }) }] };
  const leaveStyle = leaving ? { opacity: swap.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), transform: [
    { translateX: swap.interpolate({ inputRange: [0, 1], outputRange: [0, moveX(leaving.move, false)] }) }] } : null;
  const placeholder = mode.kind === "province" ? words.searchIn(provinces.find((p) => p.id === mode.id)?.name ?? "") : words.search;
  const lift = rise.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : height, 0] });
  // The scrim follows the panel: derived from the same values that move it (its opening and her drag), so it is always
  // exactly as faded as the panel is down, while she drags, when she reverses and as it closes.
  const scrim = Animated.multiply(show, drag.interpolate({ inputRange: [0, height], outputRange: [1, 0.35], extrapolate: "clamp" }));
  // The browser's Back steps back exactly like Android's (the search, then the governorate, then the sheet).
  useLayerBack(true, back);

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={back}>
      <KeyboardRoom behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, justifyContent: "flex-end", alignItems: "center" }}>
        <Animated.View style={[abs, { opacity: scrim }]}>
          <Pressable style={{ flex: 1, backgroundColor: theme.scrim }} accessibilityRole="button" accessibilityLabel="إغلاق النافذة" onPress={() => close()} />
        </Animated.View>
        <Animated.View ref={panel} accessibilityViewIsModal aria-modal onLayout={(e) => { panelHeight.current = e.nativeEvent.layout.height; }}
          style={{ width: "100%", maxWidth: 580, height: "92%", backgroundColor: theme.surface, borderTopLeftRadius: theme.radius.xl ?? theme.radius.lg, borderTopRightRadius: theme.radius.xl ?? theme.radius.lg,
            opacity: reduced ? show : 1, transform: [{ translateY: Animated.add(drag, lift) }] }}>
          <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: "100%", height: 400, backgroundColor: theme.surface }} />
          <View {...pan.panHandlers} style={dragSurface}>
            <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 40, height: 5, borderRadius: 3, alignSelf: "center", marginTop: 10, backgroundColor: theme.line }} />
            <View style={{ ...rtlRow, justifyContent: "space-between", paddingRight: 20, paddingLeft: 10, paddingTop: 8, paddingBottom: 6 }}>
              <T size={22} bold accessibilityRole="header" style={{ flex: 1 }}>{words.title}</T>
              <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" onPress={() => close()} hitSlop={4}
                style={({ pressed }) => ({ width: touch, height: touch, borderRadius: touch / 2, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? theme.surfaceAlt : "transparent" })}>
                <CloseGlyph color={theme.ink} />
              </Pressable>
            </View>
          </View>
          {!noAreas && <View style={{ ...rtlRow, marginHorizontal: 16, marginBottom: 12, minHeight: 52, borderWidth: focused ? 2 : 1.5, borderColor: focused ? theme.brand : theme.fieldLine ?? theme.inkSoft,
            borderRadius: theme.radius.md, paddingHorizontal: focused ? 13.5 : 14, gap: 10, backgroundColor: theme.surface }}>
            <SearchGlyph color={theme.inkSoft} />
            <TextInput value={query} onChangeText={type} placeholder={placeholder} placeholderTextColor={theme.inkSoft} accessibilityLabel={placeholder}
              onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} returnKeyType="search" autoCorrect={false} autoCapitalize="none" maxLength={60}
              selectionColor={theme.brand} maxFontSizeMultiplier={1.25}
              style={[{ flex: 1, minWidth: 0, paddingVertical: 10, color: theme.ink, fontSize: px(16), fontFamily: theme.font.regular, textAlign: "right", writingDirection: "rtl" },
                Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]} />
            {!!query && <Pressable accessibilityRole="button" accessibilityLabel="مسح البحث" onPress={() => type("")} hitSlop={10}
              style={({ pressed }) => ({ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? theme.line : theme.surfaceAlt })}>
              <CloseGlyph color={theme.inkSoft} size={16} />
            </Pressable>}
          </View>}
          <View style={{ flex: 1, overflow: "hidden" }} onLayout={(e) => setBodyTop(e.nativeEvent.layout.y)}>
            {/* The pane on its way out is drawn only: not touched, not read twice by a screen reader. */}
            {leaving && <Animated.View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={[abs, leaveStyle]}>
              {renderPane(leaving.pane, false)}
            </Animated.View>}
            <Animated.View key={paneKey(pane)} style={[abs, enterStyle]}>{renderPane(pane, true)}</Animated.View>
          </View>
          {flight?.to && <FlyingTile flight={flight as Flight & { to: LayoutRectangle }} fly={fly} fill={fill} />}
        </Animated.View>
      </KeyboardRoom>
      {/* Outside the keyboard room, so a toast stays below the status bar while the panel rises with the keyboard. */}
      <ToastLayer />
    </Modal>
  );
}

// The tile's card and its name fly separately: the card stretches into the pill (a plain shape scales cleanly), the name
// only travels, so the letters never stretch.
function FlyingTile({ flight, fly, fill }: { flight: Flight & { to: LayoutRectangle }; fly: Animated.Value; fill: string }) {
  const theme = useUITheme();
  const { px } = useType();
  const { from, to } = flight;
  const range = (a: number, b: number) => fly.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  const nameRight = (r: LayoutRectangle, pad: number) => r.x + r.width - pad;
  const half = Math.round(px(16) * 1.5) / 2;
  const nameMiddle = from.y + (flight.nameTop ?? Math.max(8, (from.height - 43) / 2)) + half;
  // The name flies on one line, as wide as the pill keeps it (its back arrow and padding take 50).
  const nameWidth = Math.max(40, to.width - 50);
  // Drawn only (the pill underneath is the control a screen reader reaches).
  return (
    <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={abs}>
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: to.x, top: to.y, width: to.width, height: to.height, transform: [
        { translateX: range(from.x + from.width / 2 - (to.x + to.width / 2), 0) }, { translateY: range(from.y + from.height / 2 - (to.y + to.height / 2), 0) },
        { scaleX: range(from.width / to.width, 1) }, { scaleY: range(from.height / to.height, 1) }] }}>
        <Animated.View style={[abs, { borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, opacity: range(1, 0) }]} />
        <Animated.View style={[abs, { borderRadius: to.height / 2, backgroundColor: fill, opacity: fly }]} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={{ position: "absolute", right: flight.panel - nameRight(to, 34), top: to.y + to.height / 2 - half, maxWidth: nameWidth, transform: [
        { translateX: range(nameRight(from, 14) - nameRight(to, 34), 0) }, { translateY: range(nameMiddle - (to.y + to.height / 2), 0) }] }}>
        <Animated.View style={{ opacity: range(1, 0) }}><T size={16} bold numberOfLines={1} style={{ maxWidth: nameWidth }}>{flight.name}</T></Animated.View>
        <Animated.View style={{ position: "absolute", right: 0, top: 0, opacity: fly }}><T size={16} bold numberOfLines={1} color={theme.onBrand} style={{ maxWidth: nameWidth }}>{flight.name}</T></Animated.View>
      </Animated.View>
    </View>
  );
}

function Caption({ children, end, live }: { children: ReactNode; end?: string; live?: boolean }) {
  const theme = useUITheme();
  return (
    <View style={{ ...rtlRow, justifyContent: "space-between", paddingHorizontal: 20, marginTop: 4 }}>
      <T size={13} color={theme.inkSoft} accessibilityLiveRegion={live ? "polite" : undefined}>{children}</T>
      {!!end && <T size={13} color={theme.inkSoft}>{end}</T>}
    </View>
  );
}

type LetterSection = { key: string; letter: string; data: readonly PlaceArea[] };
// Virtualised: a governorate may hold fifty areas or more, and a catalogue without governorates lists all of them.
function AreaList({ list, area, planting, onPick, bottomInset, header, empty }: {
  list: readonly PlaceArea[]; area: string; planting: string | null; onPick: (a: PlaceArea) => void; bottomInset: number; header?: ReactElement; empty?: ReactElement;
}) {
  const sections = useMemo<LetterSection[]>(() => !list.length ? []
    : groupByLetter(list)?.map((s) => ({ key: s.letter, letter: s.letter, data: s.items })) ?? [{ key: "all", letter: "", data: sortPlaces(list) }], [list]);
  // Reopened on her governorate, the list starts at her area, not at «أ»: the checked row is the answer to «what did I
  // choose?» and it may sit two hundred rows down. Rows far down are drawn only when reached, so the first tries fail:
  // each failure scrolls to an estimate of the row, lets the rows there be drawn, and tries again, for about a second.
  // The list shows once it stands at her area (or after half a second whatever happens), so she never watches it jump.
  const listRef = useRef<SectionList<PlaceArea, LetterSection>>(null);
  const reduced = useReduceMotion();
  const target = useMemo(() => {
    for (let sectionIndex = 0; sectionIndex < sections.length; sectionIndex++) {
      const at = sections[sectionIndex].data.findIndex((a) => a.id === area);
      // A section's own header is its item 0, so its first area is item 1.
      if (at >= 0) return { sectionIndex, itemIndex: at + 1 };
    }
    return null;
  }, [sections, area]);
  const aimed = useRef(false);
  const tries = useRef(0);
  const revealed = useRef(!target);
  const shown = useRef(new Animated.Value(target ? 0 : 1)).current;
  // While aiming, rows are drawn ten screens either side of where the list stands (React Native's default) and in large
  // batches, so an estimate that falls short in a short list (landscape, larger text) still draws her row at once; then
  // back to three screens and batches of ten.
  const [wide, setWide] = useState(!!target);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);
  const reveal = () => {
    if (revealed.current) return;
    revealed.current = true;
    landRun(Animated.timing(shown, { toValue: 1, duration: reduced ? 120 : 160, easing: ease.out, useNativeDriver: native }), () => { shown.setValue(1); setWide(false); }, 160);
  };
  const aim = () => {
    if (!target) return;
    const before = tries.current;
    listRef.current?.scrollToLocation({ ...target, viewPosition: 0.35, animated: false });
    // A failed try reports itself at once (onScrollToIndexFailed, below); no report means the list stands at her area.
    if (tries.current === before) reveal();
  };
  return (
    <Animated.View style={{ flex: 1, opacity: shown }}>
      <SectionList ref={listRef} sections={sections} keyExtractor={(a) => a.id} stickySectionHeadersEnabled={false} initialNumToRender={14} windowSize={wide ? 21 : 7} maxToRenderPerBatch={wide ? 80 : 10}
        onLayout={() => {
          if (aimed.current || !target) return;
          aimed.current = true;
          timers.current.push(setTimeout(reveal, 500));
          requestAnimationFrame(aim);
        }}
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          if (++tries.current > 24) { reveal(); return; }
          listRef.current?.getScrollResponder()?.scrollTo({ y: Math.max(0, index * averageItemLength - 120), animated: false });
          timers.current.push(setTimeout(aim, 50));
        }}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" extraData={`${area}|${planting ?? ""}`}
        contentContainerStyle={{ paddingTop: 4, paddingBottom: 24 + bottomInset }} ListHeaderComponent={header} ListEmptyComponent={empty}
        renderSectionHeader={({ section }) => section.letter ? <LetterHeader letter={section.letter} /> : null}
        renderItem={({ item }) => <View style={{ paddingHorizontal: 16 }}>
          <AreaRow area={item} label={item.name} chosen={item.id === area} planting={planting === item.id} onPick={onPick} />
        </View>} />
    </Animated.View>
  );
}

// The catalogue holds no delivery area yet: the reason, what she can do, and the way back. The pin settles into its
// circle once, the place mark with nowhere to be planted yet.
function NoAreas({ body, onClose }: { body: string; onClose: () => void }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const settle = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(settle, { toValue: 1, duration: reduced ? 150 : 260, delay: reduced ? 0 : 140, easing: ease.out, useNativeDriver: native }).start();
  }, [settle, reduced]);
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 28, paddingBottom: 96, gap: 8 }}>
      <View style={{ width: 76, height: 76, borderRadius: 38, marginBottom: 6, alignItems: "center", justifyContent: "center", backgroundColor: theme.brandSoft }}>
        <Animated.View style={{ opacity: settle, transform: reduced ? [] : [{ translateY: settle.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }] }}>
          <PinOutline size={34} color={theme.brand} />
        </Animated.View>
      </View>
      <T size={18} bold center accessibilityRole="header">{NO_AREAS_TITLE}</T>
      <T size={15} color={theme.inkSoft} center>{body}</T>
      <Pressable accessibilityRole="button" accessibilityLabel="رجوع إلى الطلب" onPress={onClose}
        style={({ pressed }) => ({ marginTop: 10, minHeight: touch, minWidth: 160, paddingHorizontal: 22, borderRadius: touch / 2, alignItems: "center", justifyContent: "center",
          backgroundColor: pressed ? theme.surfaceAlt : theme.surface, borderWidth: 1, borderColor: theme.line, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
        <T size={15} bold color={theme.brand}>رجوع إلى الطلب</T>
      </Pressable>
    </View>
  );
}
function LetterHeader({ letter }: { letter: string }) {
  const theme = useUITheme();
  return (
    <View style={{ ...rtlRow, gap: 10, minHeight: 28, paddingHorizontal: 22 }} accessibilityRole="header">
      <T size={13} bold color={theme.brand}>{letter}</T>
      <View style={{ flex: 1, height: 1, backgroundColor: theme.line, marginTop: 3 }} />
    </View>
  );
}

function SearchPane({ query, scope, provinces, areas, area, planting, bottomInset, onArea, onProvince, onClear, canBrowse, words }: {
  words: PlaceLabels; query: string; scope?: string; provinces: readonly PlaceProvince[]; areas: readonly PlaceArea[]; area: string; planting: string | null; bottomInset: number;
  onArea: (a: PlaceArea) => void; onProvince: (id: string, name: string) => void; onClear: () => void; canBrowse: boolean;
}) {
  const theme = useUITheme();
  const inScope = useMemo(() => searchPlaces(query, provinces, areas, { province: scope }), [query, scope, provinces, areas]);
  // Nothing inside the chosen governorate (Damascus and its countryside are easily mixed up): the other governorates'
  // areas are shown, each under its governorate, rather than a dead end.
  const wider = useMemo(() => scope && !inScope.total ? searchPlaces(query, provinces, areas) : null, [scope, inScope.total, query, provinces, areas]);
  const outside = !!wider && (wider.total > 0 || wider.provinces.length > 0);
  const found = outside ? wider : inScope;
  const scoped = !!scope && !outside;
  const scopeName = scope ? provinces.find((p) => p.id === scope)?.name ?? "" : "";
  const empty = !found.total && !found.provinces.length;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 24 + bottomInset }}>
      {outside && <T size={15} bold style={{ paddingHorizontal: 20, paddingTop: 2 }}>{`لا نتائج في مناطق ${scopeName}`}</T>}
      <Caption live>{empty ? "" : `${outside ? "في محافظات أخرى · " : ""}${resultsLabel(found.total, scoped ? 0 : found.provinceCount)}`}</Caption>
      <View style={{ paddingHorizontal: 16, paddingTop: 6 }}>
        {found.provinces.map(({ province, range }) => (
          <Pressable key={province.id} accessibilityRole="button" accessibilityLabel={`محافظة ${province.name}`} onPress={() => onProvince(province.id, province.name)}
            style={({ pressed }) => ({ ...rtlRow, minHeight: 60, gap: 10, paddingRight: 12, paddingLeft: 8, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.line,
              marginBottom: 6, backgroundColor: pressed ? theme.surfaceAlt : theme.surface })}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={16} bold><Marked text={province.name} range={range} /></T>
              <T size={13} color={theme.inkSoft}>{`محافظة · ${areaCountLabel(areas.filter((a) => a.province_id === province.id).length)}`}</T>
            </View>
            <Chevron color={theme.inkSoft} />
          </Pressable>
        ))}
        {found.areas.map((m) => (
          <AreaRow key={m.area.id} area={m.area} range={m.range} sub={scoped ? undefined : m.province?.name}
            label={scoped || !m.province ? m.area.name : `${m.area.name}، ${m.province.name}`} chosen={m.area.id === area} planting={planting === m.area.id} onPick={onArea} />
        ))}
        {found.total > found.areas.length && <T size={13} color={theme.inkSoft} center style={{ paddingVertical: 12 }}>{words.moreLetters}</T>}
        {empty && <View style={{ alignItems: "center", gap: 6, paddingVertical: 28 }}>
          <T size={17} bold center>{scope ? `لا نتائج في مناطق ${scopeName} ولا في غيرها` : "لا نتائج مطابقة"}</T>
          <T size={14} color={theme.inkSoft} center>{canBrowse ? words.tryAnotherOrBrowse : words.tryAnother}</T>
          <Pressable accessibilityRole="button" accessibilityLabel={canBrowse ? "تصفّح المحافظات" : "مسح البحث"} onPress={onClear}
            style={({ pressed }) => ({ marginTop: 6, minHeight: 44, paddingHorizontal: 18, borderRadius: 22, borderWidth: 1, borderColor: theme.line, justifyContent: "center",
              backgroundColor: pressed ? theme.surfaceAlt : theme.surface })}>
            <T size={15} bold color={theme.brand}>{canBrowse ? "تصفّح المحافظات" : "مسح البحث"}</T>
          </Pressable>
        </View>}
      </View>
    </ScrollView>
  );
}

function Marked({ text, range, on }: { text: string; range?: [number, number] | null; on?: boolean }) {
  const theme = useUITheme();
  if (!range || on) return <>{text}</>;
  return <>{text.slice(0, range[0])}<Text style={{ color: theme.goldInk, backgroundColor: theme.goldSoft }}>{text.slice(range[0], range[1])}</Text>{text.slice(range[1])}</>;
}

const ms = (n: number) => n / placeTiming.plant;
// One row of a list or of the results. While it is being chosen it plays «غرس الدبوس» from a single clock: the press,
// the pin's fall and dig, the ring on the ground, the fill spreading from the pin (a mask that slides while its content
// slides back, so the words stay still and only the colour moves), then the ✓.
const AreaRow = memo(function AreaRow({ area, label, sub, range, chosen, planting, onPick }: {
  area: PlaceArea; label: string; sub?: string; range?: [number, number] | null; chosen: boolean; planting: boolean; onPick: (a: PlaceArea) => void;
}) {
  const name = area.name;
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const { fill, pin, dot } = usePinColors();
  const clock = useRef(new Animated.Value(0)).current;
  const width = useRef(new Animated.Value(480)).current;
  useEffect(() => {
    if (!planting) return;
    clock.setValue(0);
    Animated.timing(clock, { toValue: 1, duration: reduced ? 220 : placeTiming.plant, easing: Easing.linear, useNativeDriver: native }).start();
  }, [planting, reduced, clock]);
  const at = (input: number[], output: number[]) => clock.interpolate({ inputRange: input.map(ms), outputRange: output, extrapolate: "clamp" });
  const result = !!sub;
  const slot = result ? 38 : 26;
  const radius = theme.radius.md;
  const reveal = reduced ? clock.interpolate({ inputRange: [0, 1], outputRange: [1, 1] }) : at([160, 210, 260, 320, 380], [0, 0.45, 0.72, 0.92, 1]);
  const hidden = Animated.multiply(reveal.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), width);
  const content = (on: boolean) => (
    <View style={{ ...rtlRow, minHeight: result ? 64 : 50, paddingRight: 12, paddingLeft: 10, gap: 10 }}>
      <View style={{ width: slot, height: slot, borderRadius: slot / 2, alignItems: "center", justifyContent: "center",
        backgroundColor: result ? on ? withAlpha(theme.onBrand, 0.14) : theme.brandSoft : "transparent" }}>
        {!on && (chosen && !planting ? <PinSolid size={result ? 22 : 20} body={theme.gold} dot={theme.heroFrom} />
          : <View style={{ opacity: result ? 1 : 0.55 }}><PinOutline size={result ? 20 : 18} color={result ? theme.brand : theme.inkSoft} /></View>)}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={16} bold={chosen && !planting && !on} color={on ? theme.onBrand : chosen && !planting ? theme.brand : theme.ink} numberOfLines={3}>
          <Marked text={name} range={range} on={on} />
        </T>
        {result && <T size={13} color={on ? withAlpha(theme.onBrand, 0.85) : theme.inkSoft} numberOfLines={1}>{sub}</T>}
      </View>
      {on ? <CheckReveal clock={clock} reduced={reduced} color={theme.onBrand} />
        : chosen && !planting ? <CheckGlyph color={theme.brand} /> : <View style={{ width: 24 }} />}
    </View>
  );
  return (
    <Animated.View style={{ transform: [{ scale: planting && !reduced ? at([0, 50, 100], [1, 0.985, 1]) : 1 }] }}>
      <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: chosen }} aria-checked={chosen} onPress={() => onPick(area)}
        onLayout={(e) => width.setValue(e.nativeEvent.layout.width)}
        style={({ pressed }) => ({ borderRadius: radius, overflow: "hidden", backgroundColor: chosen && !planting ? theme.brandSoft : pressed ? theme.surfaceAlt : "transparent" })}>
        {planting && !reduced && <Animated.View pointerEvents="none" style={[abs, { backgroundColor: theme.surfaceAlt, opacity: at([0, 20, 160, 200], [0, 1, 1, 0]) }]} />}
        {content(false)}
        {planting && <Animated.View pointerEvents="none" style={[abs, { overflow: "hidden", borderTopLeftRadius: radius, borderBottomLeftRadius: radius,
          opacity: reduced ? at([0, 160], [0, 1]) : 1, transform: [{ translateX: hidden }] }]}>
          <Animated.View style={[abs, { backgroundColor: fill, transform: [{ translateX: Animated.multiply(hidden, -1) }] }]}>{content(true)}</Animated.View>
        </Animated.View>}
        {planting && <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, right: 12 + slot / 2 - 13, width: 26, alignItems: "center", justifyContent: "center" }}>
          {!reduced && <Animated.View style={{ position: "absolute", width: 26, height: 10, borderRadius: 13, borderWidth: 2, borderColor: theme.gold,
            opacity: at([160, 180, 400], [0, 0.55, 0]), transform: [{ translateY: 11 }, { scale: at([160, 220, 300, 400], [0.4, 1, 1.4, 1.6]) }] }} />}
          <Animated.View style={{ transformOrigin: "50% 100%", opacity: reduced ? at([0, 120], [0, 1]) : at([40, 70], [0, 1]), transform: reduced ? [] : [
            { translateY: at([40, 70, 100, 130, 160, 190, 220, 260], [-24, -22.3, -17.3, -8.8, 3, 1.2, 0.4, 0]) },
            { scaleX: at([40, 140, 190, 240], [0.7, 0.95, 1.14, 1]) }, { scaleY: at([40, 140, 190, 240], [0.7, 0.95, 0.86, 1]) }] }}>
            <PinSolid size={26} body={pin} dot={dot} />
          </Animated.View>
        </View>}
      </Pressable>
    </Animated.View>
  );
});

// The ✓ is drawn from its first stroke to its last: a mask opens left to right while the mark inside stays put.
function CheckReveal({ clock, reduced, color }: { clock: Animated.Value; reduced: boolean; color: string }) {
  const open = clock.interpolate({ inputRange: reduced ? [0.5, 1] : [ms(300), ms(440)], outputRange: [0, 1], extrapolate: "clamp" });
  if (reduced) return <Animated.View style={{ width: 24, opacity: open }}><CheckGlyph color={color} size={24} /></Animated.View>;
  return (
    <View style={{ width: 24, height: 24, overflow: "hidden" }}>
      <Animated.View style={{ width: 24, height: 24, overflow: "hidden", transform: [{ translateX: open.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] }}>
        <Animated.View style={{ transform: [{ translateX: open.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }}><CheckGlyph color={color} size={24} /></Animated.View>
      </Animated.View>
    </View>
  );
}

function Suggestions({ list, areas, provinces, planting, onPick }: {
  list: readonly PlaceSuggestion[]; areas: readonly PlaceArea[]; provinces: readonly PlaceProvince[]; planting: string | null; onPick: (a: PlaceArea) => void;
}) {
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  return (
    // Right to left by hand: the row is reversed and starts scrolled to its end, so the first card sits on the right.
    <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}
      contentContainerStyle={{ flexDirection: "row-reverse", gap: 8, paddingHorizontal: 16, paddingVertical: 2 }}>
      {list.map((s) => {
        const place = areas.find((a) => a.id === s.area)!;
        const provinceName = provinces.find((p) => p.id === place.province_id)?.name ?? "";
        return <SuggestionCard key={s.area} suggestion={s} name={place.name} province={provinceName} planting={planting === place.id} onPress={() => onPick(place)}
          gold={s.tone === "gold"} />;
      })}
    </ScrollView>
  );
}

function SuggestionCard({ suggestion, name, province, planting, onPress, gold }: {
  suggestion: PlaceSuggestion; name: string; province: string; planting: boolean; onPress: () => void; gold: boolean;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const { fill } = usePinColors();
  const on = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!planting) return;
    on.setValue(0);
    Animated.timing(on, { toValue: 1, duration: reduced ? 150 : 200, easing: ease.out, useNativeDriver: native }).start();
  }, [planting, reduced, on]);
  const body = (lit: boolean) => (
    <View style={{ minWidth: 128, maxWidth: 180, paddingVertical: 8, paddingHorizontal: 12, gap: 2 }}>
      <View style={{ ...rtlRow, gap: 4 }}>
        {gold ? <UserGlyph color={lit ? theme.onBrand : theme.goldInk} /> : <HistoryGlyph color={lit ? theme.onBrand : theme.inkSoft} />}
        <T size={12} bold={gold} color={lit ? theme.onBrand : gold ? theme.goldInk : theme.inkSoft}>{suggestion.tag}</T>
      </View>
      <T size={15} bold numberOfLines={1} color={lit ? theme.onBrand : theme.ink}>{name}</T>
      {!!province && <T size={12} numberOfLines={1} color={lit ? withAlpha(theme.onBrand, 0.85) : theme.inkSoft}>{province}</T>}
    </View>
  );
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${suggestion.tag}: ${name}${province ? "، " + province : ""}`} onPress={onPress}
      style={({ pressed }) => ({ borderRadius: theme.radius.md, borderWidth: 1, overflow: "hidden", borderColor: gold ? withAlpha(theme.gold, 0.55) : theme.line,
        backgroundColor: gold ? theme.goldSoft : theme.surface, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {body(false)}
      {planting && <Animated.View pointerEvents="none" style={[abs, { backgroundColor: fill, opacity: on, transform: [{ scale: reduced ? 1 : on.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }]}>
        {body(true)}
      </Animated.View>}
    </Pressable>
  );
}
