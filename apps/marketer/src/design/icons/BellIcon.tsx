// «جرس يعرف ما يحدث» (brief §7). The dome swings from its knob; the clapper hangs from the same knob and lags with a
// wider arc, so a ring reads as a ring and not as the whole icon wobbling. Muted draws a slash; a refusal in the phone's
// settings shows a warning mark instead. See bell.ts for the event → state → motion → settle map.
import React, { useEffect, useReducer, useRef, useState } from "react";
import { Platform } from "react-native";
import { Circle, Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { dash, bell, familyStroke, tintOpacity } from "./glyphs";
import { bellBeat, bellReducer, initialBell, initialBellBeat, type BellBeatMemory, type BellMode, type BellState, type NoticeIdentity } from "./bell";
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
  // The entrance waits for the first list of notices: entering before it would bow over a count still at 0, and the
  // short ring for what is waiting would never play at launch (round-2 review).
  useEntrance(notices ? visit : undefined, item, () => dispatch({ type: "enter", at: Date.now() }));
  return { state, press: () => dispatch({ type: "press", at: Date.now() }), enter: () => dispatch({ type: "enter", at: Date.now() }) };
}

/** The badge's beat for each bell motion (bellBeat): one pulse per burst, a tick for a read. */
export function useBellBeat(state: BellState) {
  const [beat, setBeat] = useState<BadgeBeat>();
  const next = useRef(0);
  const memory = useRef<BellBeatMemory>(initialBellBeat);
  useEffect(() => {
    if (!state.seq) return;
    const answer = bellBeat(memory.current, { motion: state.motion, burstAt: state.burstAt }, Date.now());
    memory.current = answer.memory;
    if (answer.beat) { next.current += 1; setBeat({ kind: answer.beat, seq: next.current }); }
  }, [state.seq, state.motion, state.burstAt]);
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
  const lastMode = useRef(state.mode);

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
        // 480 ms: a short ring for what is waiting.
        swing([-r, r * 0.7, -r * 0.3, 0], [90, 115, 105, 170], delay);
        break;
      case "arrive":
        // 440 ms: clearer than the entrance, still a state change, not a show.
        swing([-a, a * 0.75, -a * 0.35, 0], [80, 110, 100, 150]);
        break;
      case "batch":
      case "quiet":
        // A burst within the window, or an arrival while app alerts are muted: the badge answers, the bell does not ring.
        break;
      case "readAll":
        swing([-4, 0], [120, 200]);
        break;
      case "mode": {
        const from = lastMode.current;
        halt(slash, warn);
        slash.set(ease(state.mode === "muted" ? 1 : 0, from === "muted" ? 200 : 260));
        // From muted to refused: the slash leaves first, then the warning comes (never half of each at once).
        const wait = from === "muted" && state.mode === "denied" ? 380 : 0;
        warn.set(state.mode === "denied" ? later(wait, weigh(1)) : ease(0, 160));
        if (state.mode !== "on") swing([-6, 0], [120, 220]);
        break;
      }
      default:
        break;
    }
  };
  const playRef = useRef(play);
  useEffect(() => { playRef.current = play; });
  useEffect(() => {
    if (state.seq) playRef.current();
    lastMode.current = state.mode;
  }, [state.seq, state.mode]);

  // Press: a tangible tip of the dome, the clapper answering. The centre opens at once.
  useEffect(() => {
    if (reduced) return;
    if (pressed) { halt(dome, clapper); dome.set(ease(-8, iconTiming.press)); clapper.set(later(iconTiming.lag / 2, ease(-8, iconTiming.press))); }
    else if (Date.now() > ringUntil.current) { dome.set(ease(0, iconTiming.release)); clapper.set(later(iconTiming.lag / 2, ease(0, iconTiming.release))); }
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
  // The clapper lags the dome but never leaves its mouth: its angle stays within clapperSlack° of the dome's.
  const slack = iconAmplitude.clapperSlack;
  const clapperStyle = useAnimatedStyle(() => {
    const d = dome.get();
    const offset = Math.max(-slack, Math.min(slack, clapper.get() - d));
    return { transform: [{ rotate: `${d + offset}deg` }] };
  });
  const slashDash = dash(bell.slashLength);
  const slashProps = useAnimatedProps(() => ({ strokeDashoffset: slashDash.hidden * (1 - slash.get()) }));
  const slashHalo = useAnimatedProps(() => ({ strokeDashoffset: slashDash.hidden * (1 - slash.get()) }));
  const warnStyle = useAnimatedStyle(() => ({ opacity: warn.get(), transform: [{ scale: 0.6 + 0.4 * warn.get() }] }));
  const w = bell.warning;
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin={bell.origin} style={clapperStyle}>
        <Path d={bell.clapper} stroke={color} strokeWidth={1.6} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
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
  if (mode === "denied") return `${count}، إذن الإشعارات مرفوض في إعدادات ${Platform.OS === "web" ? "المتصفح" : "الهاتف"}`;
  return count;
}
