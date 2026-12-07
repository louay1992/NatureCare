// «إشعارات الطلبات» (brief §8): the family's bell (glyphs.ts) following the phone's real notification binding.
//   status          → its mark: none (on), the slash (off: her choice), the warning (refused in the phone's settings,
//                     different from her own choice), faint (not available in this build).
//   enter           → a small bow (≤ 480 ms).
//   switch pressed  → waiting: the bell tips and holds while it breathes, only while the phone answers (the switch
//                     stays where the real state is).
//   enable approved → one short ring (≤ 440 ms), the slash retracting first if there was one.
//   disabled        → the slash is drawn (≤ 280 ms).
//   refused         → a small recoil and a red edge for a moment; the mark goes back to the real state; the screen
//                     shows the reason and «إعادة المحاولة».
//   reduced motion  → still marks; waiting is a dimmed bell.
//   a fast answer   → the answer wins: a motion still waiting for its turn (the row unseen, the entrance running) when a
//                     later one arrives is dropped, so a "wait" never plays after the ring and leaves the slash drawn.
// The motion never turns notifications on or off; the screen does, and the bell only shows what the phone answered.
import React, { useEffect } from "react";
import { Circle, Path } from "react-native-svg";
import Animated, { interpolateColor, useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { bell, dash, familyStroke, tintOpacity } from "./glyphs";
import { accountTiming, type AlertState } from "./account-states";
import { IconFrame, Part, ease, forever, glide, halt, later, sequence } from "./parts";
import { holdStill, press, release, useLatest, useRowIcon, type RowIconProps } from "./account-kit";

const Slash = Animated.createAnimatedComponent(Path);
const Dome = Animated.createAnimatedComponent(Path);

export function AlertsIcon(props: RowIconProps & { state: AlertState }) {
  const { size = 20, color, halo, state, testID } = props;
  const palette = usePalette();
  const dome = useSharedValue(0);
  const clapper = useSharedValue(0);
  const shift = useSharedValue(0);
  const breath = useSharedValue(1);
  const slash = useSharedValue(state.mode === "off" ? 1 : 0);
  const warn = useSharedValue(state.mode === "denied" ? 1 : 0);
  const alarm = useSharedValue(0);
  const all = [dome, clapper, shift, breath, slash, warn, alarm];
  const stateNow = useLatest(state);
  const marks = () => {
    const mode = stateNow.current.mode;
    slash.set(mode === "off" ? 1 : 0);
    warn.set(mode === "denied" ? 1 : 0);
  };
  const faint = () => (stateNow.current.mode === "unavailable" ? 0.55 : 1);
  const swing = (amplitudes: number[], ms: number[], wait = 0) => {
    halt(dome, clapper);
    const step = (a: number, i: number, factor: number) => (i === amplitudes.length - 1 ? ease(a * factor, ms[i]) : glide(a * factor, ms[i]));
    dome.set(later(wait, sequence(...amplitudes.map((a, i) => step(a, i, 1)))));
    // The clapper lags a little and swings only slightly wider about the same knob, so it never leaves the mouth.
    clapper.set(later(wait + 40, sequence(...amplitudes.map((a, i) => step(a, i, 1.15)))));
  };
  const { reduced, when, timers } = useRowIcon(props, {
    pre: () => { halt(dome, clapper); dome.set(0); clapper.set(0); },
    enter: (delay) => swing([-8, 3, 0], [150, 140, 170], delay),
    rest: () => { halt(...all); dome.set(0); clapper.set(0); shift.set(0); alarm.set(0); breath.set(stateNow.current.waiting !== null ? 0.6 : faint()); marks(); },
    press: () => { if (stateNow.current.waiting === null) { halt(dome, clapper); dome.set(ease(-6, press)); clapper.set(ease(-7, press + 30)); } },
    release: () => { if (stateNow.current.waiting === null) { dome.set(ease(0, release)); clapper.set(later(40, ease(0, release))); } },
  }, 480);

  useEffect(() => {
    if (!state.seq) return;
    const motion = state.motion;
    if (reduced) {
      halt(...all);
      dome.set(0); clapper.set(0); shift.set(0);
      marks();
      breath.set(motion === "wait" ? 0.6 : faint());
      if (motion === "refuse") holdStill(timers, accountTiming.problem, () => alarm.set(1), () => alarm.set(0));
      else alarm.set(0);
      return;
    }
    const seq = state.seq;
    when(() => {
      // A later state arrived while this one waited for its turn: only the latest plays.
      if (stateNow.current.seq !== seq) return;
      timers.clear();
      switch (motion) {
        case "wait":
          // Tip and hold while the phone answers; the breath is the only repeat, and it ends with the answer.
          halt(dome, clapper, breath);
          dome.set(ease(-7, 200));
          clapper.set(later(60, ease(-9, 220)));
          breath.set(sequence(ease(0.6, 300), forever(sequence(ease(1, accountTiming.waitBreath / 2), ease(0.6, accountTiming.waitBreath / 2)))));
          break;
        case "ring":
          halt(breath, slash, warn);
          breath.set(ease(1, 160));
          slash.set(ease(0, 160));
          warn.set(ease(0, 160));
          swing([-13, 10, -5, 0], [90, 110, 100, 140], 60);
          break;
        case "mute":
          halt(breath, slash, warn);
          breath.set(ease(1, 160));
          warn.set(ease(0, 140));
          slash.set(ease(1, 260));
          swing([-4, 0], [110, 170]);
          break;
        case "refuse":
          halt(breath, slash, warn, shift, alarm);
          breath.set(ease(faint(), 160));
          swing([0], [160]);
          shift.set(sequence(glide(-1.2, 70), glide(1, 80), glide(-0.5, 70), ease(0, 90)));
          alarm.set(sequence(ease(1, 140), later(accountTiming.problem - 300, ease(0, 260))));
          slash.set(ease(stateNow.current.mode === "off" ? 1 : 0, 220));
          warn.set(stateNow.current.mode === "denied" ? ease(1, 220) : ease(0, 160));
          break;
        case "mark":
          halt(breath, slash, warn);
          breath.set(ease(faint(), 200));
          slash.set(ease(stateNow.current.mode === "off" ? 1 : 0, 240));
          warn.set(stateNow.current.mode === "denied" ? ease(1, 220) : ease(0, 160));
          if (stateNow.current.mode !== "on") swing([-4, 0], [110, 170]);
          else swing([0], [160]);
          break;
        default:
          break;
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.seq, reduced]);
  // A mode read before anything moved (the first status): its mark at once.
  const firstMode = !state.seq;
  useEffect(() => {
    if (firstMode) { marks(); breath.set(faint()); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.mode, firstMode]);

  const domeStyle = useAnimatedStyle(() => ({ opacity: breath.get(), transform: [{ translateX: (shift.get() * size) / 24 }, { rotate: `${dome.get()}deg` }] }));
  const clapperStyle = useAnimatedStyle(() => ({ opacity: breath.get(), transform: [{ translateX: (shift.get() * size) / 24 }, { rotate: `${clapper.get()}deg` }] }));
  const danger = palette.danger;
  const domeProps = useAnimatedProps(() => ({ stroke: interpolateColor(alarm.get(), [0, 1], [color, danger]) }));
  const slashDash = dash(bell.slashLength);
  const slashProps = useAnimatedProps(() => ({ strokeDashoffset: slashDash.hidden * (1 - slash.get()), opacity: Math.min(1, slash.get() * 6) }));
  const warnStyle = useAnimatedStyle(() => ({ opacity: warn.get(), transform: [{ scale: 0.6 + 0.4 * warn.get() }] }));
  const w = bell.warning;
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin={bell.origin} style={clapperStyle}>
        <Path d={bell.clapper} stroke={color} strokeWidth={1.6} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
      </Part>
      <Part size={size} origin={bell.origin} style={domeStyle}>
        <Dome d={bell.dome} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} animatedProps={domeProps} />
        <Path d={bell.knob} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" />
      </Part>
      <Part size={size}>
        <Slash d={bell.slash} stroke={halo} strokeWidth={4.4} strokeLinecap="round" strokeDasharray={slashDash.array} strokeDashoffset={slashDash.hidden} animatedProps={slashProps} />
        <Slash d={bell.slash} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeDasharray={slashDash.array} strokeDashoffset={slashDash.hidden} animatedProps={slashProps} />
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
