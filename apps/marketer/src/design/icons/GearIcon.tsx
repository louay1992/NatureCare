// «الترس الذكي» (brief §5). The frame and the hub move on their own: the frame turns by whole teeth (it looks the same
// after one), the hub lags and meshes. Saving shows a loading path round the hub only while a real save runs; the check
// appears only when that save resolves. See gear.ts for the event → state → motion → settle map.
import React, { useEffect, useReducer, useRef } from "react";
import { Circle, Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { dash, gear, familyStroke, tintOpacity } from "./glyphs";
import { gearReducer, initialGear, type GearMotion } from "./gear";
import { preferenceSaves } from "./signals";
import { iconAmplitude, iconTiming } from "./tokens";
import { IconFrame, Part, ease, forever, glide, halt, later, linear, sequence, weigh } from "./parts";
import { useEntrance, useIconMotion, useSignal } from "./runtime";
import { useIconTimers } from "./timers";

const Check = Animated.createAnimatedComponent(Path);
const Hub = Animated.createAnimatedComponent(Circle);
/** Saves already shown by a gear that came back to the screen after they finished (shown once). */
const recalled = new Set<number>();

export function GearIcon({ size = 20, color, pressed = false, visit, delay = 0, saves = false, recall = false, adjusts = false, demo = 0, testID }: {
  size?: number;
  color: string;
  pressed?: boolean;
  /** Its place's visit ("home:3"): the entrance plays once per visit. */
  visit?: string;
  /** Its place in a group entering together (staggerDelay). */
  delay?: number;
  /** Follows real preference saves (DraftSheet): loading path, then the check or the recoil. */
  saves?: boolean;
  /** Coming back to the screen within a few seconds of a save that succeeded while it was away: the check, once. */
  recall?: boolean;
  /** Turns one tooth when a preference changes in an open sheet. */
  adjusts?: boolean;
  /** Preview only: each new number plays the entrance and one adjust step. */
  demo?: number;
  testID?: string;
}) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const timers = useIconTimers();
  const [state, dispatch] = useReducer(gearReducer, undefined, initialGear);
  const base = useRef(0);
  const turn = useSharedValue(0);
  const hub = useSharedValue(1);
  const hubShown = useSharedValue(1);
  const alarm = useSharedValue(0);
  const loading = useSharedValue(0);
  const loadingTurn = useSharedValue(0);
  const check = useSharedValue(0);

  const rest = (saving: boolean) => {
    halt(turn, hub, hubShown, alarm, loading, loadingTurn, check);
    timers.clear();
    turn.set(base.current);
    hub.set(saving ? 0.74 : 1);
    hubShown.set(1);
    alarm.set(0);
    loading.set(saving ? 1 : 0);
    loadingTurn.set(0);
    check.set(0);
  };

  const play = (motion: GearMotion) => {
    timers.clear();
    halt(turn, hub, hubShown, alarm, check);
    if (motion !== "saving") halt(loadingTurn);
    turn.set(base.current);
    hubShown.set(1);
    alarm.set(0);
    check.set(0);
    if (reduced) {
      // Still states only: no turning, no recoil. The state is clear at once and returns on a clock.
      loading.set(motion === "saving" ? 1 : 0);
      hub.set(motion === "saving" || motion === "saved" ? 0.74 : 1);
      if (motion === "saved") {
        hubShown.set(0);
        check.set(1);
        timers.after(iconTiming.hold + 300, () => { hubShown.set(1); check.set(0); hub.set(1); });
      }
      if (motion === "failed") {
        alarm.set(1);
        timers.after(iconTiming.problem, () => alarm.set(0));
      }
      return;
    }
    switch (motion) {
      case "enter":
        loading.set(0);
        // 8-fold symmetry: starting one tooth back is invisible, so the turn starts without a jump.
        turn.set(base.current - iconAmplitude.gearTooth);
        turn.set(later(delay, sequence(ease(base.current + 3, iconTiming.entrance - 120), glide(base.current, 160))));
        hub.set(1);
        hub.set(later(delay + iconTiming.lag, sequence(ease(0.78, 170), weigh(1))));
        break;
      case "adjust":
        loading.set(0);
        base.current += iconAmplitude.gearTooth;
        turn.set(base.current - iconAmplitude.gearTooth);
        turn.set(glide(base.current, iconTiming.state));
        hub.set(sequence(ease(0.86, 120), weigh(1)));
        break;
      case "saving":
        // A grace of 150 ms: a save that answers at once goes straight to the check, without a flash of loading.
        hub.set(later(150, ease(0.74, iconTiming.stateShort)));
        loading.set(later(150, ease(1, 180)));
        if (active) { loadingTurn.set(0); loadingTurn.set(later(150, forever(linear(360, 900)))); }
        break;
      case "saved":
        loading.set(ease(0, 150));
        hub.set(0.74);
        hub.set(later(iconTiming.hold + 160, weigh(1)));
        hubShown.set(sequence(ease(0, 160), later(iconTiming.hold, ease(1, iconTiming.stateShort))));
        check.set(later(80, sequence(ease(1, 300), later(iconTiming.hold - 220, ease(0, 200)))));
        break;
      case "failed":
        // A limited recoil: 100 ms back, 240 ms home (340 ms); the hub's warning tint holds a moment longer.
        loading.set(ease(0, 150));
        hub.set(ease(1, iconTiming.stateShort));
        turn.set(sequence(glide(base.current - iconAmplitude.gearRecoil, 100), ease(base.current, 240)));
        alarm.set(sequence(ease(1, 160), later(iconTiming.problem, ease(0, 260))));
        break;
      default:
        break;
    }
  };
  const playRef = useRef(play);
  useEffect(() => { playRef.current = play; });

  useEffect(() => { if (state.seq) playRef.current(state.motion); }, [state.seq, state.motion]);
  useEntrance(visit, "gear", () => dispatch({ type: "enter" }));

  // Real saves (DraftSheet publishes them). A gear that mounts mid-save picks the loading path up; a save that had
  // already finished when it mounted is left to `recall`.
  const save = useSignal(preferenceSaves.state);
  const knownAtMount = useRef(save.phase === "saving" ? 0 : save.id);
  useEffect(() => {
    if (!saves || save.id === knownAtMount.current) return;
    if (save.phase === "saving") dispatch({ type: "saveStart", id: save.id });
    else if (save.phase === "saved" || save.phase === "failed") {
      dispatch({ type: "saveEnd", id: save.id, ok: save.phase === "saved" });
      // A recalling gear that showed this save live does not show it again when it comes back.
      if (recall) recalled.add(save.id);
    }
  }, [saves, recall, save]);
  const recalledOnMount = useRef(false);
  const delayAtMount = useRef(delay);
  useEffect(() => {
    if (!recall || recalledOnMount.current) return;
    recalledOnMount.current = true;
    const last = preferenceSaves.state.get();
    if (last.phase === "saved" && !recalled.has(last.id) && Date.now() - last.at < iconTiming.recentSave) {
      recalled.add(last.id);
      // After its entrance (the frame turns, then the hub becomes the check). Its own timer: a motion's timers are
      // cleared by the next motion, the entrance included.
      const timer = setTimeout(() => {
        dispatch({ type: "saveStart", id: last.id });
        dispatch({ type: "saveEnd", id: last.id, ok: true });
      }, delayAtMount.current + iconTiming.entrance);
      return () => clearTimeout(timer);
    }
  }, [recall]);
  useEffect(() => {
    if (!adjusts) return;
    return preferenceSaves.adjusted.on(() => dispatch({ type: "adjust" }));
  }, [adjusts]);
  useEffect(() => {
    if (!demo) return;
    dispatch({ type: "enter" });
    timers.after(iconTiming.entrance + 220, () => dispatch({ type: "adjust" }));
  }, [demo, timers]);

  // Press: a short squeeze, and on release the frame catches the next tooth (it looks the same, so it never turns
  // back). Navigation never waits for it.
  const wasPressed = useRef(false);
  useEffect(() => {
    if (state.saving != null || reduced) return;
    if (pressed) {
      wasPressed.current = true;
      turn.set(ease(base.current + iconAmplitude.gearPress, iconTiming.press));
      hub.set(ease(0.86, iconTiming.press));
      return;
    }
    if (!wasPressed.current) return;
    wasPressed.current = false;
    // Finger up: timed, strong ease-out (not a spring), catching the next tooth.
    base.current += iconAmplitude.gearTooth;
    turn.set(ease(base.current, iconTiming.release));
    hub.set(ease(1, iconTiming.release));
  }, [pressed, reduced, state.saving, turn, hub]);

  // In the background: everything stops and settles; the loading path keeps its place if the save is still running, and
  // its loop starts again only when the app comes back (the save's own start arms it once, after the grace).
  const wasActive = useRef(active);
  useEffect(() => {
    const returned = active && !wasActive.current;
    wasActive.current = active;
    if (active) {
      if (returned && state.saving != null && !reduced) loadingTurn.set(forever(linear(360, 900)));
      return;
    }
    rest(state.saving != null);
    // rest is recreated each render; the effect only follows the app state and the save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, state.saving, reduced]);
  useEffect(() => () => halt(turn, hub, hubShown, alarm, loading, loadingTurn, check), [turn, hub, hubShown, alarm, loading, loadingTurn, check]);

  const frame = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  const hubStyle = useAnimatedStyle(() => ({ opacity: hubShown.get(), transform: [{ scale: hub.get() }] }));
  // The refusal shows as a danger hub drawn over the resting one, faded in by opacity (paint opacity renders the same on
  // the web export and on the phones; a colour interpolation did not on the web). Still four layers.
  const alarmProps = useAnimatedProps(() => ({ fillOpacity: alarm.get(), strokeOpacity: alarm.get() }));
  const loadingStyle = useAnimatedStyle(() => ({ opacity: loading.get(), transform: [{ rotate: `${loadingTurn.get()}deg` }] }));
  const checkDash = dash(gear.checkLength);
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: checkDash.hidden * (1 - check.get()) }));
  const stroke = familyStroke;
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} style={frame}>
        <Path d={gear.frame} stroke={color} strokeWidth={stroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
      </Part>
      <Part size={size} style={loadingStyle}>
        <Circle cx={12} cy={12} r={gear.loadingRadius} stroke={color} strokeWidth={1.6} strokeLinecap="round"
          strokeDasharray={`${gear.loadingLength * 0.3} ${gear.loadingLength * 0.7}`} />
      </Part>
      <Part size={size} style={hubStyle}>
        <Circle cx={12} cy={12} r={gear.hubRadius} stroke={color} strokeWidth={stroke} fill={color} fillOpacity={tintOpacity} />
        <Hub cx={12} cy={12} r={gear.hubRadius} stroke={palette.danger} strokeWidth={stroke} fill={palette.dangerSoft}
          fillOpacity={0} strokeOpacity={0} animatedProps={alarmProps} testID="gear-alarm" />
      </Part>
      <Part size={size}>
        <Check d={gear.check} stroke={palette.success} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={checkDash.array} strokeDashoffset={checkDash.hidden} animatedProps={checkProps} />
      </Part>
    </IconFrame>
  );
}
