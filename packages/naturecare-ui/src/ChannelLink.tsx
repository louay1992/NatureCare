// Connecting a Facebook Page and the Instagram professional account linked to it (5 December 2026).
// ChannelMark draws the two platforms in NatureCare's own ink (never the platforms' colours), so the 60/30/10 split holds.
// ConsentBridge explains the trip to the Facebook app: NatureCare on the right, Facebook on the left (RTL), and three dots
// that travel toward Facebook while her consent is awaited there, then back toward NatureCare while the server checks it;
// a check replaces the dots once the server confirmed. The dots stand for waiting only and stop off screen (`active`).
// ChannelPairCard is one Page in the picker: the Page row, and under it the linked Instagram account joined by a short line
// that draws in when the card is chosen (one confirmation saves both); while saving, dots run down the line; after saving,
// each row carries its own state. Reduced motion: lines are simply there, dots stand still, checks appear without drawing.
import React, { useEffect, useRef } from "react";
import { Animated, Image, Pressable, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { NatureCareFlower } from "./Flower";
import { StateGlyph } from "./StateGlyph";
import { T, rtlRow, touch } from "./internal";
import { duration, ease, native } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";

export type Channel = "facebook" | "instagram";
/** connected: a verified Meta consent saved the channel; ready: the server confirmed NatureCare may advertise with it. */
export type ChannelState = "connected" | "ready" | "waiting";
export type ChannelIdentity = { title: string; picture?: string };

export function ChannelMark({ channel, size = 22, color }: { channel: Channel; size?: number; color?: string }) {
  const theme = useUITheme();
  const ink = color ?? theme.brand;
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {channel === "facebook" ? <>
      <Circle cx={12} cy={12} r={10} fill={ink} />
      <Path d="M13.3 22v-7.6h2.5l.4-2.9h-2.9V9.7c0-.8.3-1.4 1.4-1.4h1.6V5.7c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.1H8v2.9h2.4V22z"
        fill={theme.surface} />
    </> : <>
      <Rect x={3.2} y={3.2} width={17.6} height={17.6} rx={5.4} stroke={ink} strokeWidth={2} fill="none" />
      <Circle cx={12} cy={12} r={4.1} stroke={ink} strokeWidth={2} fill="none" />
      <Circle cx={17.1} cy={6.9} r={1.25} fill={ink} />
    </>}
  </Svg>;
}

function Avatar({ channel, picture, size = 40 }: { channel: Channel; picture?: string; size?: number }) {
  const theme = useUITheme();
  const radius = channel === "facebook" ? size / 2 : theme.radius.sm;
  // Only the picture is clipped to the round (Page) or rounded (Instagram) shape; the channel badge sits outside the clip.
  return <View style={{ width: size, height: size }}>
    <View style={{ width: size, height: size, borderRadius: radius, overflow: "hidden", backgroundColor: theme.brandSoft,
      alignItems: "center", justifyContent: "center" }}>
      {picture ? <Image source={{ uri: picture }} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
        : <ChannelMark channel={channel} size={size * 0.55} />}
    </View>
    {picture && <View style={{ position: "absolute", left: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, backgroundColor: theme.surface,
      alignItems: "center", justifyContent: "center" }}><ChannelMark channel={channel} size={14} /></View>}
  </View>;
}

const stateLabel: Record<ChannelState, string> = { connected: "متصل", ready: "جاهزة للإعلان", waiting: "بانتظار صلاحية الإعلان" };
const stateText = (state: ChannelState) => state === "connected" ? stateLabel.connected : `${stateLabel.connected} · ${stateLabel[state]}`;

function StateLine({ state }: { state: ChannelState }) {
  const theme = useUITheme();
  const meaning = state === "ready" ? "done" : state === "connected" ? "info" : "attention";
  const ink = state === "ready" ? theme.success : state === "connected" ? theme.info : theme.warning;
  return <View style={[rtlRow, { gap: 6 }]} accessibilityLiveRegion="polite">
    <StateGlyph meaning={meaning} size={18} />
    <T size={12} bold color={ink}>{stateText(state)}</T>
  </View>;
}

/** Three dots that travel along a line while something is awaited. `toward`: -1 moves them left/up, 1 right/down. */
function useTravel(running: boolean) {
  const reduced = useReduceMotion();
  const flow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!running || reduced) { flow.stopAnimation(); flow.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(flow, { toValue: 1, duration: duration.brand, easing: ease.inOut, useNativeDriver: native }));
    loop.start();
    return () => loop.stop();
  }, [running, reduced, flow]);
  return { flow, moving: running && !reduced };
}

function Dots({ flow, moving, length, toward, axis, color }: {
  flow: Animated.Value; moving: boolean; length: number; toward: 1 | -1; axis: "x" | "y"; color: string;
}) {
  return <>{[0, 1, 2].map((index) => {
    const start = index / 3;
    const along = flow.interpolate({ inputRange: [0, 1], outputRange: toward === 1 ? [-length / 2, length / 2] : [length / 2, -length / 2] });
    const opacity = flow.interpolate({ inputRange: [0, Math.max(0.01, start), Math.min(0.99, start + 0.3), 1], outputRange: [0.25, 0.25, 1, 0.25] });
    const rest = (index - 1) * 10;
    const shift = moving ? Animated.add(along, rest * 0.9) : rest;
    return <Animated.View key={index} style={{ position: "absolute", width: 6, height: 6, borderRadius: 3, backgroundColor: color, opacity: moving ? opacity : 0.35,
      transform: [axis === "x" ? { translateX: shift } : { translateY: shift }] }} />;
  })}</>;
}

export type ConsentPhase = "ready" | "waiting" | "verifying" | "done" | "stopped";

/** NatureCare ⇄ Facebook. The parent passes the text it shows under the bridge. */
export function ConsentBridge({ phase, label, detail, active = true, testID }: {
  phase: ConsentPhase; label: string; detail?: string; active?: boolean; testID?: string;
}) {
  const theme = useUITheme();
  const travelling = (phase === "waiting" || phase === "verifying") && active;
  const { flow, moving } = useTravel(travelling);
  const span = 72;
  return <View testID={testID} accessible accessibilityLabel={detail ? `${label}. ${detail}` : label} accessibilityLiveRegion="polite"
    style={{ alignItems: "center", gap: 10, paddingVertical: 6 }}>
    <View style={[rtlRow, { gap: 6 }]}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: theme.brandSoft, alignItems: "center", justifyContent: "center" }}>
        <NatureCareFlower size={30} color={theme.brand} backing={null} />
      </View>
      <View style={{ width: span, height: 24, alignItems: "center", justifyContent: "center" }}>
        {phase === "done" ? <StateGlyph meaning="done" size={24} />
          : <Dots flow={flow} moving={moving} length={span - 16} toward={phase === "verifying" ? 1 : -1} axis="x"
            color={phase === "stopped" ? theme.inkSoft : theme.brand} />}
      </View>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: theme.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
        <ChannelMark channel="facebook" size={30} />
      </View>
    </View>
    <T size={15} bold center>{label}</T>
    {!!detail && <T size={13} color={theme.inkSoft} center>{detail}</T>}
  </View>;
}

export function ChannelPairCard({ page, instagram, selected, onPress, disabled, saving = false, result, instagramNote, testID }: {
  page: ChannelIdentity;
  /** The Instagram professional account Meta reports as linked to this Page, when the consent included it. */
  instagram?: ChannelIdentity;
  selected: boolean; onPress?: () => void; disabled?: boolean;
  /** The server is saving the chosen channels. */
  saving?: boolean;
  /** After saving: each channel's own state. */
  result?: { facebook?: ChannelState; instagram?: ChannelState };
  /** Shown instead of the Instagram row when the Page has no eligible Instagram account. */
  instagramNote?: string;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const draw = useRef(new Animated.Value(selected ? 1 : 0)).current;
  const press = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    // Reduced motion: the joining line follows the choice at once, without drawing in.
    if (reduced) { draw.setValue(selected ? 1 : 0); return; }
    const run = Animated.timing(draw, { toValue: selected ? 1 : 0, duration: selected ? duration.enter : duration.exit,
      easing: selected ? ease.out : ease.in, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [selected, reduced, draw]);
  const { flow, moving } = useTravel(saving && !!instagram);
  const edge = selected ? theme.brand : theme.line;
  const label = [page.title, "صفحة فيسبوك", instagram ? `مع إنستغرام ${instagram.title}` : instagramNote].filter(Boolean).join("، ");
  // After saving, the card is a summary, not a choice: each channel is read with its own state.
  const resultLabel = result && [
    [page.title, "صفحة فيسبوك", result.facebook && stateText(result.facebook)].filter(Boolean).join("، "),
    instagram && [instagram.title, "حساب إنستغرام", result.instagram && stateText(result.instagram)].filter(Boolean).join("، "),
  ].filter(Boolean).join(". ");
  const card = <Animated.View style={{ borderRadius: theme.radius.md, borderWidth: selected ? 2 : 1, borderColor: edge, backgroundColor: theme.surface,
    padding: selected ? 13 : 14, gap: 0, minHeight: touch, opacity: disabled && !selected ? 0.6 : 1, transform: [{ scale: press }] }}>
    <View style={[rtlRow, { gap: 12 }]}>
      <Avatar channel="facebook" picture={page.picture} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={15} bold numberOfLines={2}>{page.title}</T>
        {result?.facebook ? <StateLine state={result.facebook} /> : <T size={12} color={theme.inkSoft}>صفحة فيسبوك</T>}
      </View>
      {!result && <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: selected ? theme.brand : theme.fieldLine ?? theme.inkSoft,
        alignItems: "center", justifyContent: "center" }}>
        {selected && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.brand }} />}
      </View>}
    </View>
    {instagram ? <>
      <View style={{ height: 22, width: 40, alignItems: "center", justifyContent: "center", alignSelf: "flex-end" }}>
        <Animated.View style={{ position: "absolute", width: 2, height: 22, borderRadius: 1, backgroundColor: theme.line }} />
        <Animated.View style={{ position: "absolute", width: 2, height: 22, borderRadius: 1, backgroundColor: theme.brand,
          transform: [{ scaleY: draw }] }} />
        {saving && <Dots flow={flow} moving={moving} length={16} toward={1} axis="y" color={theme.gold} />}
      </View>
      <View style={[rtlRow, { gap: 12 }]}>
        <Avatar channel="instagram" picture={instagram.picture} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T size={15} bold numberOfLines={1}>{instagram.title}</T>
          {result?.instagram ? <StateLine state={result.instagram} /> : <T size={12} color={theme.inkSoft}>حساب إنستغرام مهني مرتبط بالصفحة</T>}
        </View>
      </View>
    </> : instagramNote ? <View style={[rtlRow, { gap: 8, marginTop: 10 }]}>
      <ChannelMark channel="instagram" size={16} color={theme.inkSoft} />
      <T size={12} color={theme.inkSoft} style={{ flex: 1 }}>{instagramNote}</T>
    </View> : null}
  </Animated.View>;
  if (result) return <View testID={testID} accessible accessibilityLabel={resultLabel || label}>{card}</View>;
  return <Pressable testID={testID} onPress={onPress} disabled={disabled || !onPress} accessibilityRole="radio"
    accessibilityState={{ checked: selected, disabled: !!disabled }} aria-checked={selected} accessibilityLabel={label}
    onPressIn={() => { if (!reduced) Animated.timing(press, { toValue: 0.98, duration: duration.press, useNativeDriver: native }).start(); }}
    onPressOut={() => { Animated.timing(press, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }).start(); }}>
    {card}
  </Pressable>;
}
