// The preview tools in «متحرّك وتفاعلي» (owner's brief §10).
// «جلب آخر تعديل» (FetchGlyph) follows the preview controller's real phases (fetchReducer, products.ts):
//   a fetch begins       → a short pull against the turn; if it is still running after 120 ms the arrows turn (the only
//                          loop here, and only while the fetch really runs; stopped in the background).
//   up to date or ready  → they finish on the next half turn (they look the same) and the resting dot (the family's
//                          tint: it marks no state) becomes a check, held for a moment, then the dot again. Never a
//                          check before the controller's answer.
//   failed               → they stop with a small objection and the dot turns to the warning colour; the line under
//                          the button says why.
//   reduced motion       → no turning: while waiting the arrows fade and one arc stays in full ink (a still partial
//                          turn), then the check or the warning, still.
// «معرض اللقب الحي» (SparklesGlyph): the two sparkles glow in turn, once on entrance (a real visit) or on a press; the
// gallery opens at once. A press during the glow never restarts it. The same sparkles mark the catalogue's marketing
// collections: only the chip being chosen glows, once.
import React, { useEffect, useReducer, useRef } from "react";
import { Circle, Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { familyStroke, tintOpacity } from "./glyphs";
import { fetchArrows, sparkles } from "./glyphs-products";
import { fetchReducer, initialFetch, productTiming, restingTurn, type FetchPhase } from "./products";
import { IconFrame, Part, ease, forever, glide, halt, later, linear, sequence } from "./parts";
import { useEntrance, useIconMotion } from "./runtime";
import { useIconTimers } from "./timers";
import { useChange } from "./ProductIcons";

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);

export function FetchGlyph({ size = 19, color, phase, testID }: { size?: number; color: string; phase: FetchPhase; testID?: string }) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const timers = useIconTimers();
  const [state, dispatch] = useReducer(fetchReducer, phase, initialFetch);
  const turn = useSharedValue(0);
  const dim = useSharedValue(state.spinning ? 1 : 0);
  const check = useSharedValue(0);
  const alarm = useSharedValue(0);
  const spinning = useRef(state.spinning);
  // Before the motion effect below, so a loop starting after the grace reads the current answer.
  useEffect(() => { spinning.current = state.spinning; });
  useEffect(() => { dispatch(phase); }, [phase]);
  const loop = () => {
    if (!spinning.current || reduced || !active) return;
    const from = turn.get();
    turn.set(forever(linear(from + 360, productTiming.spin)));
  };
  const stopTurn = () => {
    halt(turn);
    const now = turn.get();
    const target = restingTurn(now);
    turn.set(ease(target, Math.min(300, Math.max(150, (target - now) * 1.6))));
    return target;
  };
  useChange(state.seq, () => {
    timers.clear();
    halt(check, alarm, dim);
    if (reduced || !active) {
      halt(turn);
      turn.set(restingTurn(turn.get()));
      dim.set(state.spinning ? 1 : 0);
      check.set(state.motion === "done" ? 1 : 0);
      alarm.set(state.motion === "failed" ? 1 : 0);
      if (state.motion === "done") timers.after(productTiming.hold + 300, () => check.set(0));
      if (state.motion === "failed") timers.after(productTiming.problem, () => alarm.set(0));
      return;
    }
    switch (state.motion) {
      case "push":
        check.set(0); alarm.set(0);
        dim.set(ease(1, 160));
        halt(turn);
        turn.set(ease(turn.get() - 15, productTiming.grace));
        timers.after(productTiming.grace, loop);
        break;
      case "done": {
        stopTurn();
        dim.set(ease(0, 150));
        check.set(later(80, sequence(ease(1, 300), later(productTiming.hold, ease(0, 200)))));
        break;
      }
      case "failed": {
        const target = stopTurn();
        dim.set(ease(0, 150));
        timers.after(220, () => turn.set(sequence(glide(target - 10, 100), glide(target + 6, 100), ease(target, 100))));
        alarm.set(sequence(ease(1, 160), later(productTiming.problem, ease(0, 260))));
        break;
      }
      case "stop":
        stopTurn();
        dim.set(ease(0, 150));
        break;
      default:
        break;
    }
  });
  // In the background the loop stops (the arrows rest on a half turn); back in front, a fetch still running turns again.
  useEffect(() => {
    if (!active) { timers.clear(); halt(turn, check, alarm); turn.set(restingTurn(turn.get())); check.set(0); alarm.set(0); return; }
    if (spinning.current && !reduced) loop();
    // loop reads the latest refs; this follows the app state only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  useEffect(() => () => halt(turn, dim, check, alarm), [turn, dim, check, alarm]);
  const arrows = useAnimatedStyle(() => ({ opacity: reduced ? 1 - 0.7 * dim.get() : 1, transform: [{ rotate: `${turn.get()}deg` }] }));
  // Reduced motion, waiting: one arc and its head stay in full ink over the faded pair.
  const leadStyle = useAnimatedStyle(() => ({ opacity: reduced ? dim.get() : 0, transform: [{ rotate: `${turn.get()}deg` }] }));
  const dotStyle = useAnimatedStyle(() => ({ opacity: (1 - check.get()) * (1 - 0.4 * dim.get()), transform: [{ scale: 1 - 0.25 * Math.max(dim.get(), check.get()) }] }));
  // The warning is a dot of the warning colour over the resting one (opacity; colours animated as props do not reach
  // react-native-svg on the web export).
  const alarmProps = useAnimatedProps(() => ({ opacity: alarm.get() }));
  const checkLength = fetchArrows.checkLength;
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: (checkLength + 1.5) * (1 - check.get()), opacity: Math.min(1, check.get() * 8) }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} style={arrows}>
        <Path d={fetchArrows.arcs} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={fetchArrows.heads} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round" />
      </Part>
      <Part size={size} style={leadStyle}>
        <Path d={fetchArrows.lead} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round" />
      </Part>
      <Part size={size} style={dotStyle}>
        <Circle {...fetchArrows.dot} fill={color} fillOpacity={tintOpacity} stroke={color} strokeWidth={1} />
        <ACircle {...fetchArrows.dot} fill={palette.danger} stroke={color} strokeWidth={1} opacity={0} animatedProps={alarmProps} />
      </Part>
      <Part size={size}>
        <APath d={fetchArrows.check} stroke={palette.success} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={`${checkLength} ${checkLength + 3}`} strokeDashoffset={checkLength + 1.5} opacity={0} animatedProps={checkProps} />
      </Part>
    </IconFrame>
  );
}

export function SparklesGlyph({ size = 19, color, glow = 0, selected = false, pressed = false, visit, delay = 0, testID }: {
  size?: number; color: string; glow?: number; selected?: boolean; pressed?: boolean; visit?: string; delay?: number; testID?: string;
}) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const main = useSharedValue(1), light = useSharedValue(0), small = useSharedValue(1), spin = useSharedValue(0);
  const playing = useRef(0);
  const shine = (wait = 0) => {
    if (reduced || !active) return;
    const now = Date.now();
    if (now < playing.current) return;
    playing.current = now + wait + 440;
    halt(main, light, small, spin);
    main.set(later(wait, sequence(ease(1.08, 120), ease(1, 200))));
    light.set(later(wait, sequence(ease(1, 120), ease(0, 260))));
    small.set(0.86);
    small.set(later(wait + 140, sequence(ease(1.14, 120), ease(1, 180))));
    spin.set(0);
    spin.set(later(wait + 140, ease(90, 300)));
  };
  useEntrance(visit, "sparkles", () => shine(delay));
  useChange(glow, () => { if (glow) shine(); });
  useChange(selected, () => { if (selected) shine(); });
  // On the finger down: what it opens covers the screen right after.
  useChange(pressed, () => { if (pressed) shine(); });
  useEffect(() => {
    if (active) return;
    halt(main, light, small, spin); main.set(1); light.set(0); small.set(1); spin.set(0); playing.current = 0;
  }, [active, main, light, small, spin]);
  useEffect(() => () => halt(main, light, small, spin), [main, light, small, spin]);
  const mainStyle = useAnimatedStyle(() => ({ transform: [{ scale: main.get() }] }));
  const smallStyle = useAnimatedStyle(() => ({ transform: [{ scale: small.get() }, { rotate: `${spin.get()}deg` }] }));
  const gold = palette.gold;
  const glowProps = useAnimatedProps(() => ({ fillOpacity: 0.6 * light.get() }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin={sparkles.mainOrigin} style={mainStyle}>
        <APath d={sparkles.main} fill={gold} fillOpacity={0} animatedProps={glowProps} />
        <Path d={sparkles.main} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
      </Part>
      <Part size={size} origin={sparkles.smallOrigin} style={smallStyle}>
        <Path d={sparkles.small} stroke={color} strokeWidth={1.3} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
      </Part>
    </IconFrame>
  );
}
