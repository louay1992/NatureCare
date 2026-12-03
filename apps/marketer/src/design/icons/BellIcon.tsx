// «جرس يعرف ما يحدث» (brief §7). The dome swings from its knob; the clapper hangs from the same knob and lags with a
// wider arc, so a ring reads as a ring and not as the whole icon wobbling. Muted draws a slash; a refusal in the phone's
// settings shows a warning mark instead. See bell.ts for the event → state → motion → settle map.
import React, { useEffect, useReducer, useRef, useState } from "react";
import { Circle, Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { dash, bell, familyStroke, tintOpacity } from "./glyphs";
import { bellReducer, initialBell, type BellMode, type BellState, type NoticeIdentity } from "./bell";
import { iconAmplitude, iconTiming } from "./tokens";
import { IconFrame, Part, ease, glide, halt, later, sequence, weigh } from "./parts";
import { useEntrance, useIconMotion } from "./runtime";
import { useIconTimers } from "./timers";
import type { BadgeBeat } from "./IconBadge";

const Slash = Animated.createAnimatedComponent(Path);

/** The bell's state from the notices the app loaded, the unread count and the phone's notification state. */
export function useBell({ notices, unread, mode, visit, item = "bell" }: {
  notices?: NoticeIdentity[]; unread: number; mode: BellMode; visit?: string; item?: string;
}) {
  const [state, dispatch] = useReducer(bellReducer, undefined, () => initialBell(unread, mode));
  useEffect(() => {
    if (notices) dispatch({ type: "notices", notices, unread, at: Date.now() });
  }, [notices, unread]);
  useEffect(() => { dispatch({ type: "mode", mode, at: Date.now() }); }, [mode]);
  useEntrance(visit, item, () => dispatch({ type: "enter", at: Date.now() }));
  return { state, press: () => dispatch({ type: "press", at: Date.now() }), enter: () => dispatch({ type: "enter", at: Date.now() }) };
}

/** The badge's beat for each bell motion: one pulse for an arrival, one more when a burst settles, a tick for a read. */
export function useBellBeat(state: BellState) {
  const timers = useIconTimers();
  const [beat, setBeat] = useState<BadgeBeat>();
  const next = useRef(0);
  useEffect(() => {
    if (!state.seq) return;
    const give = (kind: BadgeBeat["kind"]) => { next.current += 1; setBeat({ kind, seq: next.current }); };
    if (state.motion === "arrive") { timers.clear(); give("pulse"); }
    else if (state.motion === "batch") { timers.clear(); timers.after(320, () => give("pulse")); }
    else if (state.motion === "readOne") give("tick");
  }, [state.seq, state.motion, timers]);
  return beat;
}

export function BellGlyph({ state, size = 20, color, pressed = false, delay = 0, halo, testID }: {
  state: BellState;
  size?: number;
  color: string;
  pressed?: boolean;
  delay?: number;
  /** The colour behind the icon, drawn under the slash and the warning mark so they read apart from the dome. */
  halo: string;
  testID?: string;
}) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const timers = useIconTimers();
  const dome = useSharedValue(0);
  const clapper = useSharedValue(0);
  const slash = useSharedValue(state.mode === "muted" ? 1 : 0);
  const warn = useSharedValue(state.mode === "denied" ? 1 : 0);
  const ringUntil = useRef(0);

  const swing = (amplitudes: number[], ms: number[], wait = 0) => {
    halt(dome, clapper);
    const steps = amplitudes.map((a, i) => (i === amplitudes.length - 1 ? ease(a, ms[i]) : glide(a, ms[i])));
    const lagging = amplitudes.map((a, i) => (i === amplitudes.length - 1 ? ease(a * iconAmplitude.clapperFactor, ms[i]) : glide(a * iconAmplitude.clapperFactor, ms[i])));
    dome.set(later(wait, sequence(...steps)));
    clapper.set(later(wait + iconTiming.lag, sequence(...lagging)));
    ringUntil.current = Date.now() + wait + ms.reduce((a, b) => a + b, 0);
  };
  const play = () => {
    const marks = () => {
      slash.set(state.mode === "muted" ? 1 : 0);
      warn.set(state.mode === "denied" ? 1 : 0);
    };
    if (reduced) { halt(dome, clapper, slash, warn); dome.set(0); clapper.set(0); marks(); return; }
    const g = iconAmplitude.bellGreet, r = iconAmplitude.bellRing, a = iconAmplitude.bellArrive;
    switch (state.motion) {
      case "greet":
        swing([-g, 2, 0], [160, 150, 170], delay);
        break;
      case "ring":
        swing([-r, r * 0.85, -r * 0.5, r * 0.22, 0], [90, 120, 110, 100, 170], delay);
        break;
      case "arrive":
        swing([-a, a * 0.9, -a * 0.55, a * 0.3, -a * 0.1, 0], [90, 125, 115, 105, 95, 170]);
        break;
      case "batch":
        // The ring of the burst keeps going; only a bell that is still rings a little.
        if (Date.now() > ringUntil.current) swing([-r, r * 0.7, -r * 0.3, 0], [90, 115, 105, 160]);
        break;
      case "readAll":
        swing([-4, 0], [120, 220]);
        break;
      case "mode":
        halt(slash, warn);
        slash.set(ease(state.mode === "muted" ? 1 : 0, 260));
        warn.set(state.mode === "denied" ? weigh(1) : ease(0, 160));
        if (state.mode !== "on") swing([-6, 0], [120, 240]);
        break;
      default:
        break;
    }
  };
  const playRef = useRef(play);
  useEffect(() => { playRef.current = play; });
  useEffect(() => { if (state.seq) playRef.current(); }, [state.seq]);

  // Press: a tangible tip of the dome, the clapper answering. The centre opens at once.
  useEffect(() => {
    if (reduced) return;
    if (pressed) { halt(dome, clapper); dome.set(ease(-8, iconTiming.press)); clapper.set(ease(-12, iconTiming.press + 30)); }
    else if (Date.now() > ringUntil.current) { dome.set(weigh(0, "swing")); clapper.set(later(iconTiming.lag, weigh(0, "swing"))); }
  }, [pressed, reduced, dome, clapper]);

  useEffect(() => {
    if (active) return;
    timers.clear();
    halt(dome, clapper, slash, warn);
    dome.set(0);
    clapper.set(0);
    slash.set(state.mode === "muted" ? 1 : 0);
    warn.set(state.mode === "denied" ? 1 : 0);
  }, [active, state.mode, timers, dome, clapper, slash, warn]);
  useEffect(() => () => halt(dome, clapper, slash, warn), [dome, clapper, slash, warn]);

  const domeStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${dome.get()}deg` }] }));
  const clapperStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${clapper.get()}deg` }] }));
  const slashDash = dash(bell.slashLength);
  const slashProps = useAnimatedProps(() => ({ strokeDashoffset: slashDash.hidden * (1 - slash.get()) }));
  const slashHalo = useAnimatedProps(() => ({ strokeDashoffset: slashDash.hidden * (1 - slash.get()) }));
  const warnStyle = useAnimatedStyle(() => ({ opacity: warn.get(), transform: [{ scale: 0.6 + 0.4 * warn.get() }] }));
  const w = bell.warning;
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin={bell.origin} style={clapperStyle}>
        <Path d={bell.clapper} stroke={color} strokeWidth={1.6} strokeLinejoin="round" fill={palette.gold} />
      </Part>
      <Part size={size} origin={bell.origin} style={domeStyle}>
        <Path d={bell.dome} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
        <Path d={bell.knob} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" />
      </Part>
      <Part size={size}>
        <Slash d={bell.slash} stroke={halo} strokeWidth={4.4} strokeLinecap="round" strokeDasharray={slashDash.array}
          strokeDashoffset={state.mode === "muted" ? 0 : slashDash.hidden} animatedProps={slashHalo} />
        <Slash d={bell.slash} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeDasharray={slashDash.array}
          strokeDashoffset={state.mode === "muted" ? 0 : slashDash.hidden} animatedProps={slashProps} />
      </Part>
      <Part size={size} origin={`${(w.cx / 24) * 100}% ${(w.cy / 24) * 100}%`} style={warnStyle}>
        <Circle cx={w.cx} cy={w.cy} r={w.r + 0.9} fill={halo} />
        <Circle cx={w.cx} cy={w.cy} r={w.r} fill={palette.warning} />
        <Path d={w.bar} stroke={palette.surface} strokeWidth={1.5} strokeLinecap="round" />
        <Circle cx={w.dot.cx} cy={w.dot.cy} r={w.dot.r} fill={palette.surface} />
      </Part>
    </IconFrame>
  );
}

export function bellLabel(unread: number, mode: BellMode) {
  const count = unread ? `الإشعارات، ${unread} غير مقروء` : "الإشعارات";
  if (mode === "muted") return `${count}، تنبيهات التطبيق متوقفة`;
  if (mode === "denied") return `${count}، إذن الإشعارات مرفوض في إعدادات الهاتف`;
  return count;
}
