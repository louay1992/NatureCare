// The three pages of the leaf design. `LeafPage`: what is in his hands now stands on the green leaf, and the rest is a white paper that slides
// up over it (the round, an order, his account). `PaperPage`: a list; its head stands on the leaf when it is one of his four places, and is
// plain white when it was opened from another page. `LeafScreen`: a moment that is the whole screen (opening, a lock, a finished round).
// The shell says once, in PageFrame, how much room the phone's edges and the bottom bar take and whether the page is one of the places.
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps, type StyleProp, type ViewStyle } from "react-native";
import { ViewportScrollView } from "../ImageWindow";
import { LinearGradient } from "expo-linear-gradient";
import { rtlRow } from "../internal";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { BAR_ROOM, BarMelt } from "./Bar";
import { useKeptPlace, usePageFrame, useRoom, useShellTone } from "./frame";
import { marksOnPaper, usePhoneBars } from "./phoneBars";
import { PullDown, type PullProps } from "./Pull";
import { usePageMove, usePaperSpot } from "./pageMove";
import { DewButton } from "./Button";
import { alpha, useLeaf } from "./colors";
import { useFoot } from "./feet";
import { gliding, moving } from "./flow";
import { Sides, SidesProvider, MineProvider, useSideGroup, type Turning } from "./Sides";
import { useFlow } from "./useFlow";
import { sizeWithin, widthOf } from "./figures";
import { GroundToneProvider, LeafGround, groundOf, useDew, useGroundTone, type GroundTone } from "./Ground";
import { OnLeafProvider, useOnLeaf } from "./onLeaf";
import { Crossing, InPlace } from "./InPlace";
import { RoundButton } from "./Rows";
import { PAPER, gutter, isBig } from "./shape";
import { springOf, standsAfter } from "./spring";
import { L, useLetters } from "./text";

/** The page's side margin, on this phone. */
export const useGutter = () => gutter(useRoom().width);

/** How large the name of a page is drawn: as much as stands on one line beside its tools. */
function titleSize(width: number, letters: number, big: boolean, tools: number) {
  const w = Math.min(width, 600);
  if (big) return Math.min(30 * letters, w * 0.094);
  if (w <= 345) return tools >= 4 ? Math.min(17 * letters, w * 0.051) : tools >= 3 ? Math.min(17 * letters, w * 0.058) : Math.min(20 * letters, w * 0.067);
  return w <= 374 ? Math.min(20.5 * letters, w * 0.07) : Math.min(22 * letters, w * 0.073);
}

/** A tool of a page's head. It knows where it stands: dew on the leaf, a quiet circle on paper. */
export function PageTool({ icon, label, onPress, count, on, disabled, testID, hint, expanded, children }: {
  icon: string; label: string; onPress: () => void; count?: number; on?: boolean; disabled?: boolean; testID?: string; hint?: string; expanded?: boolean; children?: React.ReactNode;
}) {
  const c = useLeaf(), tone = useGroundTone();
  if (useOnLeaf()) return <DewButton icon={icon} label={label} onPress={onPress} count={count} on={on} disabled={disabled} testID={testID} hint={hint} expanded={expanded} ring={groundOf(c, tone)}>{children}</DewButton>;
  return <RoundButton icon={icon} label={label} onPress={onPress} count={count} on={on} disabled={disabled} testID={testID} />;
}

export type HeadProps = {
  title?: string;
  /** One small line about it, or what it is about. */
  sub?: React.ReactNode;
  tools?: React.ReactNode;
  /** In place of the name: two names he turns between, a search box, the parts of an order. */
  middle?: React.ReactNode;
  back?: (() => void) | null; backLabel?: string;
  titleTestID?: string; testID?: string;
};

/** The head of a page: where he is, and what he can do about it. It stands still while the page moves under it. */
export function PageHead({ title, sub, tools, middle, back, backLabel, titleTestID, testID }: HeadProps) {
  const c = useLeaf(), dew = useDew(), frame = usePageFrame(), onLeaf = useOnLeaf(), { width, height } = useRoom(), letters = useLetters(), side = gutter(width);
  const go = back === null ? undefined : back ?? frame.back, big = onLeaf && !go;
  const count = React.Children.toArray(tools).length, most = titleSize(width, letters, big, count), move = usePageMove();
  // A name that would not stand whole beside its tools is smaller from the start: the web and older phones do not shrink it themselves.
  const size = (big && title ? sizeWithin(widthOf(title) * 1.12, Math.min(width, 600) - side * 2 - count * 52, most) : most) / letters;
  // A page that is only its own picture (the sign-in) has no head: the phone's own edge stays free.
  if (!go && !title && !middle && !sub && !count) return <View testID={testID} style={{ height: frame.top }} />;
  return (
    <Animated.View testID={testID} style={{ paddingTop: frame.top, opacity: (onLeaf && move?.words) || 1, transform: onLeaf && move?.aside ? [{ translateX: move.aside }] : undefined }}>
      <View style={[rtlRow, { gap: 8, minHeight: big && height <= 700 ? 58 : 60, paddingTop: big ? 8 : 6, paddingBottom: 6, paddingHorizontal: side, alignItems: big ? "flex-start" : "center" }]}>
        {!!go && (onLeaf ? <DewButton icon="back" label={backLabel ?? frame.backLabel ?? "رجوع"} onPress={go} /> : <RoundButton icon="back" label={backLabel ?? frame.backLabel ?? "رجوع"} onPress={go} style={{ marginHorizontal: -2 }} />)}
        <View style={{ flex: 1, minWidth: 0, paddingRight: go ? 4 : 0, paddingTop: big ? 2 : 0 }}>
          {middle ?? (!!title && <InPlace id={title} rise={0} testID={titleTestID}><L accessibilityRole="header" size={size} weight={big ? 800 : 700} color={onLeaf ? "#FFFFFF" : c.text} numberOfLines={big ? 1 : 2} adjustsFontSizeToFit minimumFontScale={0.7} style={big ? { lineHeight: undefined } : undefined}>{title}</L></InPlace>)}
          {typeof sub === "string" ? <InPlace id={sub} rise={0}><L size={big ? 15 : 13} color={onLeaf ? dew.soft : c.muted} style={{ marginTop: big ? 5 : 0 }}>{sub}</L></InPlace> : sub}
        </View>
        {count > 0 && <View style={[rtlRow, { gap: 8, marginTop: big ? 2 : 0 }]}>{tools}</View>}
      </View>
    </Animated.View>
  );
}

/** Two names on one head: the chosen one is the page's name, the other stands small beside it. */
export function TitlePair<K extends string>({ items, value, onChange, label }: { items: { key: K; label: string; /** Something new waits there. */ dot?: boolean; testID?: string }[]; value: K; onChange: (key: K) => void; label: string }) {
  const c = useLeaf(), dew = useDew(), onLeaf = useOnLeaf(), { width } = useRoom(), letters = useLetters(), w = Math.min(width, 600);
  const [large, small] = w <= 345 ? [23, 16.5] : w <= 374 ? [26, 17.5] : [30, 19], [room, setRoom] = useState(0);
  const sizeOf = (on: boolean) => Math.min((on ? large : small) * letters, w * (on ? 0.094 : 0.06)) / letters;
  // Beside three tools of the head on a narrow phone the names are written smaller: none of them, nor its petal, goes under a tool.
  const words = items.reduce((n, item) => n + widthOf(item.label) * 1.2 * sizeOf(item.key === value) * letters, 0), rest = items.length * 20 - 4 + (items.some((item) => item.dot !== undefined && item.key !== value) ? 14 : 0);
  const fit = room ? Math.min(1, (room - rest) / words) : 1;
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} onLayout={(event) => setRoom(event.nativeEvent.layout.width)} style={{ flexDirection: "row-reverse", alignItems: "baseline", gap: 4, marginRight: -8 }}>
      {items.map((item) => {
        const on = item.key === value, size = sizeOf(on) * fit;
        return (
          <Pressable key={item.key} testID={item.testID} accessibilityRole="tab" accessibilityLabel={item.label} aria-selected={on} accessibilityState={{ selected: on }} onPress={() => { if (!on) onChange(item.key); }} hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => [rtlRow, { minHeight: 46, paddingHorizontal: 8, gap: 5, opacity: pressed && !on ? 0.7 : 1 }]}>
            <L selectable={false} numberOfLines={1} size={size} weight={on ? 800 : 600} color={onLeaf ? (on ? "#FFFFFF" : dew.soft) : on ? c.text : c.muted} style={{ lineHeight: undefined }}>{item.label}</L>
            {item.dot && !on && <View style={{ width: 9, height: 8, borderRadius: 5, borderBottomLeftRadius: 1, backgroundColor: c.accent }} />}
          </Pressable>
        );
      })}
    </View>
  );
}

type Scrolled = NativeSyntheticEvent<NativeScrollEvent>;
/** What a scrolling part tells the page: whether something is hidden above it, and whether its end is in view. Spread `scroll` on any list. */
export function usePageEnds(room = 30) {
  const [under, setUnder] = useState(false), [end, setEnd] = useState(false), y = useRef(0), view = useRef(0), full = useRef(0);
  const read = useCallback(() => { setUnder(y.current > 3); setEnd(full.current > 0 && view.current > 0 && full.current - view.current - y.current < room); }, [room]);
  const scroll = useMemo(() => ({
    scrollEventThrottle: 16,
    onScroll: (event: Scrolled) => { y.current = event.nativeEvent.contentOffset.y; full.current = event.nativeEvent.contentSize?.height || full.current; view.current = event.nativeEvent.layoutMeasurement?.height || view.current; read(); },
    onLayout: (event: LayoutChangeEvent) => { view.current = event.nativeEvent.layout.height; read(); },
    onContentSizeChange: (_: number, height: number) => { full.current = height; read(); },
  }), [read]);
  return { under, end, scroll };
}

/** A page fades under its head, only while something is under it. */
function Under({ shown, color, height = 23, radius }: { shown: boolean; color: string; height?: number; radius?: number }) {
  if (!shown) return null;
  return <LinearGradient pointerEvents="none" colors={[color, color, alpha(color, 0)]} locations={[0, 0.14, 1]} style={{ position: "absolute", top: 0, left: 0, right: 0, height, borderTopLeftRadius: radius, borderTopRightRadius: radius, zIndex: 2 }} />;
}

/** The buttons that stay in view under a page that scrolls; over the bar they stand clear of its flower too. */
export function PageFoot({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const c = useLeaf(), frame = usePageFrame(), side = useGutter(), told = useFoot(), move = usePageMove();
  return (
    <Animated.View onLayout={told} style={[{ paddingHorizontal: side, paddingTop: 4, paddingBottom: frame.bar ? BAR_ROOM + frame.bottom + 34 : 14 + frame.bottom, backgroundColor: c.bg, opacity: move?.paperSeen ?? 1 }]}>
      <LinearGradient pointerEvents="none" colors={[alpha(c.bg, 0), c.bg]} style={{ position: "absolute", left: 0, right: 0, top: -25, height: 26 }} />
      {/* The buttons come up into their place; what they stand on is there, so that nothing behind the page shows. */}
      <Animated.View testID={testID} style={[{ gap: 8 }, style, move?.foot && { transform: [{ translateY: move.foot }] }]}>{children}</Animated.View>
    </Animated.View>
  );
}

type Stood = { on: boolean; /** What the buttons were when they left. */ last: React.ReactNode; moving: boolean };
/** Buttons that come to a page that stands already rise from under its edge, and sink back behind it. */
class FootPlace extends React.Component<{ foot?: React.ReactNode; still: boolean; stands: (on: boolean) => void }, Stood> {
  state: Stood = { on: !!this.props.foot, last: this.props.foot, moving: false };
  static getDerivedStateFromProps({ foot, still }: { foot?: React.ReactNode; still: boolean }, was: Stood): Partial<Stood> { return { on: !!foot, last: foot || was.last, moving: was.on === !!foot ? was.moving : !still }; }
  stands = () => this.setState({ moving: false });
  componentDidUpdate(_: unknown, was: Stood) { const { on, moving } = this.state; if (was.on !== on || was.moving !== moving) this.props.stands(on && !moving); }
  render() { const { on, last, moving } = this.state; return on || moving ? <FootRise on={on} moving={moving} stands={this.stands}>{last}</FootRise> : null; }
}
const Footing = ({ foot, stands }: { foot?: React.ReactNode; /** Whether the page ends at its buttons, and not behind the bar. */ stands: (on: boolean) => void }) => <FootPlace foot={foot} stands={stands} still={useReduceMotion()} />;
function FootRise({ on, moving, stands, children }: { on: boolean; moving: boolean; stands: () => void; children: React.ReactNode }) {
  const [at] = useState(() => new Animated.Value(moving ? 1 : 0)), [high, setHigh] = useState(0), box = useRef<React.ComponentRef<typeof View>>(null);
  useLayoutEffect(() => {
    if (!moving) { at.setValue(0); return; }
    const tall = box.current?.getBoundingClientRect?.().height;
    if (tall) setHigh(tall);
    return landRun(Animated.spring(at, { toValue: on ? 0 : 1, ...springOf("fold"), useNativeDriver: native, isInteraction: false }), stands, standsAfter("fold"));
  }, [moving, on, at, stands]);
  // While it moves it lies over the page, which has its whole height until the buttons stand.
  return <Animated.View ref={box as never} pointerEvents={on ? "auto" : "none"} aria-hidden={!on || undefined} style={moving ? { position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 1, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [0, high + 26] }) }] } : undefined}><PageFoot>{children}</PageFoot></Animated.View>;
}

const Ends = createContext<ReturnType<typeof usePageEnds>["scroll"] | null>(null);
/** The room a list leaves at its foot: the bar and the phone's edge, or only a breath over the page's own buttons. */
export function usePageRoom() {
  const frame = usePageFrame(), foot = useContext(Foot);
  return foot ? 28 : 28 + frame.bottom + (frame.bar ? BAR_ROOM : 0);
}
const Foot = createContext(false);

/** The scrolling body of a PaperPage. A list of its own (FlatList) spreads `usePageList()` instead. */
export function PageScroll({ children, contentContainerStyle, onScroll, onLayout, onContentSizeChange, onScrollBeginDrag, gap, ref, ...props }: ScrollViewProps & { gap?: number; ref?: React.Ref<React.ElementRef<typeof ScrollView>> }) {
  const { contentContainerStyle: room, attach, ...list } = usePageList();
  const both = useCallback((node: React.ElementRef<typeof ScrollView> | null) => { attach(node); if (typeof ref === "function") ref(node); else if (ref) ref.current = node; }, [attach, ref]);
  return (
    <ViewportScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} {...props} {...list} ref={both}
      onScroll={(event) => { list.onScroll(event); onScroll?.(event); }} onLayout={(event) => { list.onLayout(event); onLayout?.(event); }} onContentSizeChange={(w, h) => { list.onContentSizeChange(w, h); onContentSizeChange?.(w, h); }}
      onScrollBeginDrag={(event) => { list.onScrollBeginDrag(); onScrollBeginDrag?.(event); }}
      style={[{ flex: 1 }, props.style]} contentContainerStyle={[room, { gap }, contentContainerStyle]}>
      {children}
    </ViewportScrollView>
  );
}
/** For a list of the page's own kind: its margins, its room at the foot, what tells the page where it stands, and where he left it (give `attach` to its ref). */
export function usePageList() {
  const ends = useContext(Ends), side = useGutter(), room = usePageRoom(), frame = usePageFrame(), kept = useKeptPlace();
  return { attach: kept.attach, contentOffset: kept.initial, scrollEventThrottle: 16, onScrollBeginDrag: kept.onTouch,
    onScroll: (event: Scrolled) => { ends?.onScroll(event); kept.onScroll(event); },
    onLayout: (event: LayoutChangeEvent) => { ends?.onLayout(event); kept.onLayout(event.nativeEvent.layout.height); },
    onContentSizeChange: (width: number, height: number) => { ends?.onContentSizeChange(width, height); kept.onSize(height); },
    contentContainerStyle: { paddingHorizontal: side, paddingTop: frame.root ? 16 : 6, paddingBottom: room, width: "100%", maxWidth: 760, alignSelf: "center" } as ViewStyle };
}

/** Any list of the page (a ScrollView, a FlatList) as its only child: it is brought back to where he left it, tells the page where it stands,
 *  ends above the bar, and is drawn down for fresh data when the page can fetch. The list's own handlers still run. */
export function PageList({ refresh, children }: { refresh?: PageRefresh; children: React.ReactElement<Record<string, any>> }) {
  const list = usePageList(), frame = usePageFrame(), y = useRef(0), own = children.props, { attach } = list, ref = own.ref as React.Ref<unknown> | undefined;
  const both = useCallback((node: unknown) => { attach(node); if (typeof ref === "function") ref(node); else if (ref) ref.current = node; }, [attach, ref]);
  const atTop = useCallback(() => y.current <= 1, []);
  const child = React.cloneElement(children, {
    ref: both, scrollEventThrottle: 16, contentOffset: own.contentOffset ?? list.contentOffset,
    contentContainerStyle: [own.contentContainerStyle, frame.bar && { paddingBottom: list.contentContainerStyle.paddingBottom }],
    onScroll: (event: Scrolled) => { y.current = event.nativeEvent.contentOffset.y; list.onScroll(event); own.onScroll?.(event); },
    onLayout: (event: LayoutChangeEvent) => { list.onLayout(event); own.onLayout?.(event); },
    onContentSizeChange: (w: number, h: number) => { list.onContentSizeChange(w, h); own.onContentSizeChange?.(w, h); },
    onScrollBeginDrag: (event: Scrolled) => { list.onScrollBeginDrag(); own.onScrollBeginDrag?.(event); },
  });
  return refresh ? <PullDown {...refresh} atTop={atTop}>{child}</PullDown> : child;
}

/** A list or a form under a head. `strip`: the parts of the page, on the leaf with it. `fixed`: what stands over the list and does not move. */
export function PaperPage({ strip, beside, fixed, foot, children, testID, refresh, ...head }: HeadProps & { strip?: React.ReactNode; /** One of the pages of a SideGroup, chosen by its strip (which stays) or by its title (the strip goes with the page). */ beside?: "strip" | "title"; fixed?: React.ReactNode; foot?: React.ReactNode; refresh?: PageRefresh; children: React.ReactNode }) {
  const c = useLeaf(), frame = usePageFrame(), side = useGutter(), ends = usePageEnds(), move = usePageMove(), spot = usePaperSpot(), [footed, setFooted] = useState(!!foot), flows = useFlow(), turning = useRef<Turning | null>(null), [turns] = useState<Turning>(() => ({ before: () => turning.current?.before() ?? (() => {}) })), { under } = ends, atTop = useCallback(() => !under, [under]);
  useShellTone("");
  usePhoneBars(frame.root ? "light" : marksOnPaper(c.dark), marksOnPaper(c.dark));
  const group = useSideGroup(!!beside), names = group && beside === "strip" ? group : null, aside = (part: React.ReactNode) => (group && !names ? <Sides group={group} part="strip" fit>{part}</Sides> : part), list = refresh ? <PullDown {...refresh} atTop={atTop}>{children}</PullDown> : children;
  const top = (
    <OnLeafProvider value={frame.root}>
      <PageHead {...head} />
      {!!strip && <Animated.View style={{ paddingHorizontal: side, paddingBottom: frame.root ? 12 : 8, marginTop: frame.root ? 0 : 8, opacity: (frame.root && move?.words) || 1, transform: frame.root && move?.aside ? [{ translateX: move.aside }] : undefined }}>{aside(<SidesProvider value={turns}>{strip}</SidesProvider>)}</Animated.View>}
    </OnLeafProvider>
  );
  // Beside another page what stands over the list is the page's own, and goes with it; beside another part of this one it stays.
  const around = (part: React.ReactNode, whole: boolean) => (whole ? (group ? <Sides group={group} part="body">{part}</Sides> : part) : strip && !names ? <Sides turning={turning}>{part}</Sides> : part);
  const body = (
    <Ends.Provider value={ends.scroll}>
      <Foot.Provider value={!!foot}>
        {around(<>
        {!!fixed && <View style={{ paddingHorizontal: side, paddingTop: frame.root ? 16 : 0, paddingBottom: 6 }}>{fixed}</View>}
        <View style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
          {around(list, false)}
          <Under shown={ends.under} color={c.bg} radius={frame.root && !fixed ? 12 : undefined} />
          {frame.bar && !footed && <BarMelt color={c.bg} inset={frame.bottom} gone={ends.end} />}
        </View>
        </>, true)}
        <Footing foot={foot} stands={setFooted} />
      </Foot.Provider>
    </Ends.Provider>
  );
  if (!frame.root) return <View ref={flows} testID={testID} style={{ flex: 1, backgroundColor: c.bg, paddingRight: frame.rail }}><MineProvider value={names}>{top}{body}</MineProvider></View>;
  return (
    <View ref={flows} testID={testID} style={{ flex: 1, paddingRight: frame.rail }}>
      <MineProvider value={names}>
      {top}
      <Animated.View ref={(node) => { if (spot) spot.paper = node as never; }} testID="page-paper" style={{ flex: 1, minHeight: 0, backgroundColor: c.bg, borderTopLeftRadius: PAPER, borderTopRightRadius: PAPER, overflow: "hidden", transform: move?.paper ? [{ translateY: move.paper }] : undefined }}>{body}</Animated.View>
      </MineProvider>
    </View>
  );
}

const web = Platform.OS === "web";
/** While the paper glides, what hangs out under the page makes it no longer: a hard scroll would run out into it and jump back. Not `hidden`, for the lead sticks. */
const CLIPPED = { overflow: "clip" } as unknown as ViewStyle;
/** Drawing the page down fetches what is new. */
export type PageRefresh = Omit<PullProps, "atTop" | "onLeaf" | "children">;

/** The lead became longer or shorter at once: the paper sets out from where its edge was, and glides to where it belongs. */
function usePaperGlide({ turn, top, y, to }: { turn: string; top: string; y: React.RefObject<number>; to: () => void }) {
  const reduced = useReduceMotion(), lead = useRef<React.ComponentRef<typeof View>>(null), [at] = useState(() => new Animated.Value(0)), [on, setOn] = useState(false), last = useRef({ turn, top, high: 0 }), landing = useRef<() => void>(undefined);
  const now = useRef(to);
  useEffect(() => { now.current = to; });
  useLayoutEffect(() => {
    const was = last.current, high = lead.current?.getBoundingClientRect?.().height ?? 0, first = was.top !== top;
    if (was.turn === turn && !first) return;
    last.current = { turn, top, high: high || was.high };
    let left = 0;
    landing.current?.();
    at.stopAnimation((value) => { left = value; });
    const edge = Math.max(0, was.high - y.current) + left;
    if (first && y.current > 0) now.current();
    const from = edge - Math.max(0, high - (first ? 0 : y.current));
    if (reduced || !high || !was.high || Math.abs(from) < 2) { at.setValue(0); setOn(false); return; }
    at.setValue(from);
    setOn(true);
    landing.current = landRun(Animated.spring(at, { toValue: 0, ...springOf("fold"), useNativeDriver: native, isInteraction: false }), () => { at.setValue(0); setOn(false); }, standsAfter("fold"));
  }, [turn, top, at, y, reduced]);
  useEffect(() => () => landing.current?.(), []);
  return { lead, at, on, high: (height: number) => { last.current.high = height; } };
}

/**
 * A page whose first part stands on the leaf (`lead`) and stays there while the white paper slides up over it. A lead longer than the phone
 * is drawn along until its end is in view. `action`, its main button, never goes under the bar: it stands over it until its own place comes up.
 */
export function LeafPage({ lead, action, after, children, tone = "", ground, testID, scrollRef, refresh, onScroll, paperStyle, foot, turn = "", top = turn, ...head }: HeadProps & {
  /** What its lead says now: when that changes the paper glides to its new place, and its button goes with the words. */ turn?: string; /** Which page it is now: another one begins at its top. */ top?: string;
  lead: React.ReactNode; action?: React.ReactNode; after?: React.ReactNode; children?: React.ReactNode; tone?: GroundTone;
  /** It brings its own leaf: a page that lies over another one. The places share the shell's. */ ground?: boolean;
  scrollRef?: React.Ref<React.ElementRef<typeof ScrollView>>; refresh?: PageRefresh; onScroll?: (y: number) => void; paperStyle?: StyleProp<ViewStyle>; foot?: React.ReactNode;
}) {
  const c = useLeaf(), frame = usePageFrame(), { width, height } = useRoom(), side = gutter(width), letters = useLetters();
  const at = useRef(new Animated.Value(0)).current;
  const [view, setView] = useState(0), [high, setHigh] = useState(0), [full, setFull] = useState(0), [press, setPress] = useState({ y: 0, h: 0 }), button = useRef<React.ComponentRef<typeof View>>(null);
  const [footed, setFooted] = useState(!!foot), flows = useFlow();
  const dock = foot ? 0 : frame.bar ? BAR_ROOM + frame.bottom : frame.bottom, colour = groundOf(c, tone);
  // How far the lead goes before it stands still: until its foot is in view over the bar.
  const over = Math.max(0, high - (view - dock - (frame.bar ? 30 : 24))), most = Math.max(0, full - view);
  const kept = useKeptPlace(), move = usePageMove(), spot = usePaperSpot(), y = useRef(0), report = useRef(onScroll);
  // The phone's keys lie on the leaf until the paper has come up under them.
  const [drawn, setDrawn] = useState(false), need = high - view + frame.bottom / 2, needed = useRef(need);
  useShellTone(tone);
  usePhoneBars("light", foot || need <= 0 || drawn ? marksOnPaper(c.dark) : "light");
  useEffect(() => { report.current = onScroll; needed.current = need; setDrawn(y.current >= need); }, [onScroll, need]);
  const events = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { y: at } } }], { useNativeDriver: native, listener: (event: Scrolled) => { y.current = event.nativeEvent.contentOffset.y; if (spot) spot.y = y.current; setDrawn(y.current >= needed.current); kept.onScroll(event); report.current?.(y.current); } }), [at, kept]);
  const scroller = useRef<React.ElementRef<typeof ScrollView>>(null);
  const both = useCallback((node: React.ElementRef<typeof ScrollView> | null) => { kept.attach(node); scroller.current = node; if (typeof scrollRef === "function") scrollRef(node); else if (scrollRef) scrollRef.current = node; }, [kept, scrollRef]);
  const atTop = useCallback(() => y.current <= 1, []);
  const hold = at.interpolate({ inputRange: [0, Math.max(1, over), Math.max(1, over) + 10000], outputRange: [0, 0, 10000], extrapolateLeft: "extend" });
  const limit = view - dock - 35 - press.h, early = view > 0 && press.h > 0 ? Math.min(0, limit - press.y) : 0;
  const lift = early < 0 ? at.interpolate({ inputRange: [0, -early], outputRange: [early, 0], extrapolate: "clamp" }) : 0;
  const stuck = early < 0 ? at.interpolate({ inputRange: [0, Math.max(1, -early - 20), Math.max(2, -early)], outputRange: [1, 1, 0], extrapolate: "clamp" }) : 0;
  // Where the paper's edge stands inside the zone that melts under the bar.
  const zone = BAR_ROOM + 74 + frame.bottom, start = view - zone, edge = Math.max(0, high - start);
  const slide = at.interpolate({ inputRange: [0, Math.max(1, edge)], outputRange: [Math.min(edge, zone), 0], extrapolate: "clamp" });
  const back = Animated.multiply(slide, -1);
  const last = at.interpolate({ inputRange: [Math.max(0, most - 30), Math.max(1, most)], outputRange: [1, 0], extrapolate: "clamp" });
  const cover = at.interpolate({ inputRange: [Math.max(0, high - 12), Math.max(1, high)], outputRange: [0, 1], extrapolate: "clamp" });
  const glide = usePaperGlide({ turn, top, y, to: () => scroller.current?.scrollTo({ y: 0, animated: false }) });
  useLayoutEffect(() => {
    if (!spot) return;
    const { lead: node } = glide, where = () => { const box = node.current?.getBoundingClientRect?.(), cut = spot.frame?.getBoundingClientRect?.(); return box?.width && cut ? Math.max(cut.y, box.y + box.height) : null; };
    spot.belongs = where;
    // On its way between two places: a lead that came out longer moves the edge in the same frame, not once it has been measured.
    if (move?.paper) spot.moved?.();
    return () => { if (spot.belongs === where) spot.belongs = undefined; };
  });
  // The browser tells a part's size when it changes, not its place: the button went down with the words over it.
  const placed = () => { const top = (button.current as unknown as { offsetTop?: number } | null)?.offsetTop; if (top !== undefined) setPress((was) => (Math.abs(was.y - top) < 1 ? was : { ...was, y: top })); };
  const body = (
    <Animated.ScrollView ref={both as never} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" scrollEventThrottle={16} onScroll={events} contentOffset={kept.initial} onScrollBeginDrag={kept.onTouch}
      onLayout={(event: LayoutChangeEvent) => { setView(event.nativeEvent.layout.height); kept.onLayout(event.nativeEvent.layout.height); }} onContentSizeChange={(_: number, height: number) => { setFull(height); kept.onSize(height); }} contentContainerStyle={[{ flexGrow: 1 }, web && glide.on && CLIPPED]}>
      <Animated.View ref={glide.lead as never} onLayout={(event) => { glide.high(event.nativeEvent.layout.height); setHigh(event.nativeEvent.layout.height); spot?.moved?.(); placed(); }}
        style={[{ paddingTop: 4, paddingHorizontal: side, paddingBottom: isBig(letters) ? 14 : 26, width: "100%", maxWidth: 760, alignSelf: "center", zIndex: 0, opacity: (!move?.rest && move?.words) || 1 }, web ? ({ position: "sticky", top: -over, transform: move?.aside ? [{ translateX: move.aside }] : undefined } as unknown as ViewStyle) : { transform: move?.aside ? [{ translateY: hold }, { translateX: move.aside }] : [{ translateY: hold }] }]}>
        <OnLeafProvider value>
          {lead}
          <Crossing id={turn} what={{ action, y: press.y + early }}>{({ comes, old, goes }) => <>
          {!!old?.what.action && <Animated.View {...moving} pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: "absolute", left: side, right: side, top: old.what.y, zIndex: 2, opacity: goes }}>{old.what.action}</Animated.View>}
          {!!action && (
            <Animated.View ref={button} onLayout={(event) => setPress({ y: event.nativeEvent.layout.y, h: event.nativeEvent.layout.height })} style={{ zIndex: 2, transform: [{ translateY: lift }] }}>
              {early < 0 && (
                <Animated.View pointerEvents="none" style={{ position: "absolute", left: -60, right: -60, top: -26, bottom: -90, opacity: stuck }}>
                  <LinearGradient colors={[alpha(colour, 0), colour]} style={{ height: 34 }} /><View style={{ flex: 1, backgroundColor: colour }} />
                </Animated.View>
              )}
              {/* One and the same part before, during and after: made anew it would come in once more when the turn is over. */}
              <Animated.View style={comes && { opacity: comes }}>{action}</Animated.View>
            </Animated.View>
          )}
          </>}</Crossing>
          {after}
        </OnLeafProvider>
      </Animated.View>
      <Animated.View {...(move?.paper ? moving : glide.on ? gliding : null)} ref={(node) => { if (spot) spot.paper = node as never; }} testID="page-paper" style={[{ flexGrow: 1, zIndex: 1, backgroundColor: c.bg, opacity: move?.paperSeen ?? 1, transform: move?.paper ? [{ translateY: move.paper }] : glide.on ? [{ translateY: glide.at }] : undefined, borderTopLeftRadius: PAPER, borderTopRightRadius: PAPER, boxShadow: "0px -18px 38px -22px rgba(0,26,10,0.6)", paddingTop: 20, paddingHorizontal: side, paddingBottom: 28 + dock }, paperStyle]}>
        {/* White from its first frame, for it is not a part that comes in; and as far as the screen goes, for he may touch again on the way. */}
        {glide.on && <View {...moving} pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: "100%", height, backgroundColor: c.bg }} />}
        <Animated.View style={{ width: "100%", maxWidth: 760, alignSelf: "center", opacity: move?.inside ?? 1 }}><OnLeafProvider value={false}>{children}</OnLeafProvider></Animated.View>
      </Animated.View>
    </Animated.ScrollView>
  );
  return (
    <GroundToneProvider value={tone}>
      <View ref={flows} testID={testID} style={{ flex: 1, paddingRight: frame.rail }}>
        {ground && <Animated.View style={[StyleSheet.absoluteFill, { opacity: move?.ground ?? 1 }]}><LeafGround tone={tone} across={frame.across} /></Animated.View>}
        <OnLeafProvider value><PageHead {...head} /></OnLeafProvider>
        <View ref={(node) => { if (spot) spot.frame = node; }} style={{ flex: 1, minHeight: 0, borderTopLeftRadius: PAPER, borderTopRightRadius: PAPER, overflow: "hidden" }}>
          {refresh ? <PullDown {...refresh} atTop={atTop} onLeaf>{body}</PullDown> : body}
          <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: 20, opacity: cover }}>
            <LinearGradient colors={[c.bg, c.bg, alpha(c.bg, 0)]} locations={[0, 0.14, 1]} style={{ flex: 1, borderTopLeftRadius: 12, borderTopRightRadius: 12 }} />
          </Animated.View>
          {frame.bar && !footed && view > 0 && (
            <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: zone, opacity: last, overflow: "hidden" }}>
              {edge > 0 && <><LinearGradient colors={[alpha(colour, 0), alpha(colour, 0), colour]} locations={[0, 0.65, 1]} style={{ height: 40 }} /><View style={{ flex: 1, backgroundColor: colour }} /></>}
              {/* The paper's own melt, cut where the paper begins: its frame goes down with the edge, and what is in it stays. */}
              <Animated.View style={[StyleSheet.absoluteFill, { overflow: "hidden", borderTopLeftRadius: PAPER, borderTopRightRadius: PAPER, transform: [{ translateY: slide }] }]}>
                <Animated.View style={{ height: zone, transform: [{ translateY: back }] }}>
                  <LinearGradient colors={[alpha(c.bg, 0), c.bg]} style={{ height: 38 }} /><View style={{ flex: 1, backgroundColor: c.bg }} />
                </Animated.View>
              </Animated.View>
            </Animated.View>
          )}
        </View>
        <Footing foot={foot} stands={setFooted} />
      </View>
    </GroundToneProvider>
  );
}

/** A moment that is the whole screen, on the leaf: one thing in its middle, and what he does about it at the foot. */
export function LeafScreen({ children, foot, top, tone = "", ground = true, testID }: { children: React.ReactNode; foot?: React.ReactNode; top?: React.ReactNode; tone?: GroundTone; ground?: boolean; testID?: string }) {
  const frame = usePageFrame();
  usePhoneBars("light", "light");
  return (
    <GroundToneProvider value={tone}>
      <OnLeafProvider value>
        <View testID={testID} style={{ flex: 1, paddingRight: frame.rail }}>
          {ground && <LeafGround tone={tone} across={frame.across} />}
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: frame.top + 12, paddingHorizontal: 28, paddingBottom: 20, alignItems: "center" }}>
            {top}
            <View style={{ flexGrow: 1, width: "100%", maxWidth: 420, alignItems: "center", justifyContent: "center", gap: 4 }}>{children}</View>
          </ScrollView>
          {!!foot && <View style={{ width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 18, paddingTop: 4, paddingBottom: 14 + frame.bottom, gap: 8 }}>{foot}</View>}
        </View>
      </OnLeafProvider>
    </GroundToneProvider>
  );
}
