// What the pages of the captain's own sale are made of: a page that lies over the gallery, a window from anywhere in it, a product's picture
// with its count, the count he adds with, and the part of a sale that is for him alone.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, BackHandler, Image, Modal, Pressable, TextInput, View, useWindowDimensions, type ImageSourcePropType } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Amount, Bill, Facts, L, LeafIcon, PageFrameProvider, Row, Rows, landRun, leaf, useDew, useGutter, useLeaf, useLetters, useOnGround, type Fact } from "@naturecare/ui";
import { useUITheme } from "@naturecare/ui/src/theme";
import { settled } from "@naturecare/ui/src/leaf/spring";
import { ascii } from "../../domain/model";
import type { Preferences } from "../../domain/preferences";
import { familyPicture } from "../FieldKit";
import { useAnimatedValue } from "../animation";
import { Sheet, useMotion, useTheme } from "../primitives";
import { native } from "@naturecare/ui/src/motion";

/** A product's own picture, or the one of its kind. */
export const pictureOf = (image: string | null | undefined, ...names: (string | null | undefined)[]): ImageSourcePropType =>
  image ? { uri: image } : familyPicture(names.filter(Boolean).join(" "));

/** Android's back key while this stands: the last one to come answers first. */
export function useBackKey(onBack: () => void) {
  const latest = useRef(onBack);
  useEffect(() => { latest.current = onBack; });
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { latest.current(); return true; });
    return () => sub.remove();
  }, []);
}

type CloseRef = React.MutableRefObject<(() => void) | null>;
/** A whole page of the design over the one he came from: in from the side, with the phone's edges its own. What it covers stays as he left it. */
export function OverPage({ onClose, closeRef, locked = false, onLocked, backLabel, onLeaf, testID, children }: {
  onClose: () => void; closeRef?: CloseRef;
  /** Something is on its way: it cannot be left, and pressing back says why. */ locked?: boolean; onLocked?: () => void;
  backLabel?: string; /** Its head stands on the green leaf. */ onLeaf?: boolean; testID?: string; children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets(), { colors } = useTheme(), own = useRef<(() => void) | null>(null), close = closeRef ?? own;
  const why = useRef(onLocked);
  useEffect(() => { why.current = onLocked; });
  const frame = useMemo(() => ({ top: insets.top, bottom: insets.bottom, root: false, bar: false, back: () => { if (locked) why.current?.(); else close.current?.(); }, backLabel: backLabel ?? "رجوع" }), [insets.top, insets.bottom, locked, backLabel, close]);
  return (
    <Sheet title="" edge="details" ownFrame="page" onClose={onClose} closeRef={close} closeDisabled={locked} testID={testID}>
      <StatusBar style={onLeaf || colors.dark ? "light" : "dark"} />
      <PageFrameProvider value={frame}><View style={{ flex: 1, backgroundColor: colors.bg }}>{children}</View></PageFrameProvider>
    </Sheet>
  );
}

/** A window of the sale, from the gallery or from a page over it. Android's back closes it and nothing else. */
export function Window({ onClose, closeRef, ...props }: Omit<React.ComponentProps<typeof Sheet>, "closeRef"> & { closeRef?: CloseRef }) {
  const own = useRef<(() => void) | null>(null), close = closeRef ?? own;
  return <Modal visible transparent statusBarTranslucent navigationBarTranslucent onRequestClose={() => close.current?.()}><Sheet {...props} closeRef={close} onClose={onClose} /></Modal>;
}

/** A product with how many of it: one leaf, read by its number. `large` leads a window. */
export function Unit({ image, figure, note, times, tone, large }: { image: ImageSourcePropType; figure: number | string; note?: string; /** «×3» */ times?: boolean; tone?: "low" | "gone"; large?: boolean }) {
  const c = useLeaf(), letters = useLetters(), { width } = useWindowDimensions(), narrow = width <= 345, small = width <= 369;
  const fill = tone === "low" ? c.warnFill : tone === "gone" ? c.redFill : c.tint, ink = tone === "low" ? c.warn : tone === "gone" ? c.red : c.primary, said = typeof figure === "number" ? figure.toLocaleString("en-US") : figure;
  const picture = large ? (small ? 88 : 112) : narrow ? 46 : 54, high = large ? (small ? 88 : 112) : Math.max(56, 40.6 * letters + 6);
  return (
    <View style={[{ flexDirection: "row-reverse", height: high, overflow: "hidden", backgroundColor: fill, flexShrink: 0 }, large ? { borderRadius: small ? 26 : 32, borderBottomLeftRadius: 11 } : { borderRadius: 19, borderBottomLeftRadius: 7 }]}>
      <Image source={image} resizeMode="cover" accessible={false} accessibilityIgnoresInvertColors style={{ width: picture, height: "100%", opacity: tone === "gone" ? 0.55 : 1 }} />
      <View style={{ minWidth: large ? (small ? 66 : 92) : 40 * letters + 8, paddingHorizontal: large ? 14 : 8, alignItems: "center", justifyContent: "center" }}>
        <L center weight={large ? 800 : 700} size={(large ? (said.length > 4 ? 30 : small ? 38 : 50) : said.length > 5 ? 15 : 20) * (large ? Math.min(letters, 1.15) / letters : 1)} color={ink} numberOfLines={1} style={{ lineHeight: undefined, writingDirection: times ? "rtl" : "ltr" }}>{times ? "\u200F×" + said : said}</L>
        {!!note && <L center size={large ? 14 : 12} color={tone ? ink : c.muted} numberOfLines={1} style={{ lineHeight: undefined, marginTop: large ? -3 : -1 }}>{note}</L>}
      </View>
    </View>
  );
}

/** One product of a sale that is written down: what it is and how many, its name, and one line about it. */
export function UnitRow({ image, figure, times = true, title, amount, note, noteColor, end, onPress, label, testID, noteText }: {
  image: ImageSourcePropType; figure: number | string; times?: boolean; title: string; amount?: string; note?: string; noteColor?: string; noteText?: string; end?: React.ReactNode; onPress?: () => void; label?: string; testID?: string;
}) {
  const c = useLeaf(), ground = useOnGround(), { width } = useWindowDimensions();
  const body = (
    <>
      <Unit image={image} figure={figure} times={times} note={noteText} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <L weight={600}>{title}</L>
        {!!amount && <L weight={700} size={16}>{amount}</L>}
        {!!note && <L size={13} color={noteColor ?? c.muted}>{note}</L>}
      </View>
      {end}
    </>
  );
  const box = { flexDirection: "row-reverse", alignItems: "center", gap: width <= 339 ? 11 : 14, minHeight: 74, paddingVertical: 9, paddingHorizontal: ground ? 14 : 0, width: "100%" } as const;
  if (!onPress) return <View testID={testID} style={box}>{body}</View>;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label ?? [title, amount, note].filter(Boolean).join("، ")} onPress={onPress} style={({ pressed }) => [box, { opacity: pressed ? 0.7 : 1 }]}>{body}</Pressable>;
}

/** One key of the pill, at its place in it. */
function PillKey({ icon, label, onPress, off, width, testID, word }: { icon: string; label: string; onPress: () => void; off: boolean; width: number | "100%"; testID?: string; /** Said in place of the mark. */ word?: string }) {
  const c = useLeaf();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={onPress} style={({ pressed }) => ({ width, height: 50, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.55 : 1 })}>
      <View style={{ opacity: off ? 0.35 : 1 }}>{word ? <L weight={700} color={c.primary}>{word}</L> : <LeafIcon name={icon} size={icon === "plus" ? 21 : 20} />}</View>
    </Pressable>
  );
}

/** Money and goods change hands with two acts of his, never one. Where he chose one touch the old window asked before it; on a page the button is held. */
export const twoActs = (prefs: Preferences): Preferences => (prefs.deliveryHold === "tap" ? { ...prefs, deliveryHold: "2" } : prefs);

export const PILL = 143, SHUT = 50;
/** How many of a product are in the cart. It lies there whole from the start and only the leaf around it opens, so neither the line nor the plus moves. */
export function Pill({ value, max, name, onAdd, onChange, disabled, wide, plusID, testID, addName }: {
  value: number; max: number; name: string; /** The plus: the first piece and each one after it. */ onAdd: () => void; onChange: (value: number) => void;
  disabled?: boolean; /** As wide as its box, and says «أضف» while it is shut. */ wide?: boolean; plusID?: string; testID?: string; addName?: string;
}) {
  const c = useLeaf(), { font } = useUITheme(), motion = useMotion(), letters = useLetters(), open = value > 0, at = useAnimatedValue(open ? 1 : 0);
  const [typed, setTyped] = useState<string | null>(null), [room, setRoom] = useState(PILL), added = useRef(0);
  useEffect(() => {
    if (!motion) { at.stopAnimation(); at.setValue(open ? 1 : 0); return; }
    const ms = open ? 270 : 200;
    return landRun(Animated.timing(at, { toValue: open ? 1 : 0, duration: ms, easing: settled, useNativeDriver: native, isInteraction: false }), () => at.setValue(open ? 1 : 0), ms);
  }, [open, motion, at]);
  const full = value >= max, hidden = wide ? 0 : room - SHUT;
  const slide = at.interpolate({ inputRange: [0, 1], outputRange: [-hidden, 0] }), stay = at.interpolate({ inputRange: [0, 1], outputRange: [hidden, 0] });
  const come = at.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] });
  const more = () => { added.current = Date.now(); setTyped(null); onAdd(); };
  // The bin comes to lie where he has just pressed twice: a third press in the same breath does not empty the line.
  const less = () => { if (value > 1 || Date.now() - added.current > 380) { setTyped(null); onChange(value - 1); } };
  const write = (text: string) => {
    const figures = ascii(text).replace(/\D/g, "").slice(0, 5);
    if (!figures) { setTyped(""); return; }
    const n = Math.min(Number(figures), max);
    setTyped(n ? null : figures);
    if (n && n !== value) onChange(n);
  };
  return (
    <View onLayout={wide ? (event) => setRoom(event.nativeEvent.layout.width) : undefined} pointerEvents="box-none" style={[{ width: wide ? "100%" : PILL, height: 50, overflow: "hidden", flexShrink: 0 }, leaf("key")]}>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: c.tint, transform: [{ translateX: slide }] }, leaf("key")]} />
      <Animated.View pointerEvents={open ? "box-none" : "none"} style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, overflow: "hidden", transform: [{ translateX: slide }] }}>
        <Animated.View pointerEvents="box-none" style={{ flex: 1, transform: [{ translateX: stay }] }}>
          <Animated.View pointerEvents={open ? "box-none" : "none"} accessibilityElementsHidden={!open} importantForAccessibility={open ? "auto" : "no-hide-descendants"} aria-hidden={!open || undefined}
            style={{ position: "absolute", top: 0, bottom: 0, right: 0, left: 50, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", opacity: at, transform: [{ translateX: come }] }}>
            {open && <PillKey icon={value <= 1 ? "trash" : "minus"} label={(value <= 1 ? "احذف " : "إنقاص ") + name} onPress={less} off={!!disabled} width={49} />}
            {open && <TextInput testID={testID} accessibilityLabel={"كمية " + name} editable={!disabled} value={typed ?? String(value)} onChangeText={write} onBlur={() => setTyped(null)} keyboardType="number-pad" selectTextOnFocus maxLength={5} maxFontSizeMultiplier={1.2}
              style={{ width: value > 9999 ? 58 : value > 999 ? 50 : 44, height: 42, padding: 0, borderRadius: 14, backgroundColor: c.paper, color: c.text, textAlign: "center", fontFamily: font.bold, fontSize: 17 * Math.min(letters, 1.2), ...({ outlineStyle: "none" } as object) }} />}
          </Animated.View>
        </Animated.View>
      </Animated.View>
      <View style={wide && !open ? { position: "absolute", left: 0, right: 0, top: 0 } : { position: "absolute", left: 0, top: 0 }}>
        <PillKey icon="plus" testID={plusID} label={open ? "زيادة " + name : addName ?? "أضف " + name} onPress={more} off={!!disabled || full} width={wide && !open ? "100%" : 50} word={wide && !open ? "أضف" : undefined} />
      </View>
    </View>
  );
}

/** The figure a page is about, large on the green leaf, with what it is over it and one line under it. */
export function Lead({ label, value, hidden, currency, note, over, children, testID, word, quick }: {
  label?: string; value?: number; hidden?: boolean; currency?: string; note?: string; over?: React.ReactNode; children?: React.ReactNode; testID?: string; /** In place of an amount. */ word?: string; quick?: boolean;
}) {
  const dew = useDew(), { width } = useWindowDimensions(), side = useGutter();
  return (
    <View style={{ paddingTop: 2 }}>
      {over}
      {!!label && <L size={17} color="#FFFFFF">{label}</L>}
      {word ? <L size={32} weight={800} color="#FFFFFF" style={{ lineHeight: undefined }}>{word}</L>
        : <Amount testID={testID} name={label} value={value ?? 0} hidden={hidden} currency={currency} size={60} room={Math.min(width, 760) - side * 2} color="#FFFFFF" quietColor={dew.soft} quick={quick} />}
      {!!note && <L color={dew.soft} style={{ marginTop: 6 }}>{note}</L>}
      {children}
    </View>
  );
}

/** «لك وحدك»: what he owes for these goods and what is his in them. Closed until he opens it, because the customer looks at the same phone. */
export function Mine({ open, onToggle, note, facts, children, testID }: { open: boolean; onToggle: () => void; note: string; facts: (Fact | false | null | undefined)[]; children?: React.ReactNode; testID?: string }) {
  const turn = <View style={{ transform: [{ rotate: open ? "90deg" : "-90deg" }] }}><LeafIcon name="chev" size={20} /></View>;
  if (!open) return <Rows><Row testID={testID} icon="eye" title="لك وحدك" note={note} hint="يظهر ما عليك للإدارة وربحك" onPress={onToggle} /></Rows>;
  return (
    <Bill>
      <Row testID={testID} icon="eyeoff" title="لك وحدك" note="المسها لتخفيها قبل أن يرى الزبون هاتفك" end={turn} onPress={onToggle} />
      <Facts items={facts} style={{ paddingHorizontal: 16, paddingBottom: 8 }} />
      {children}
    </Bill>
  );
}
