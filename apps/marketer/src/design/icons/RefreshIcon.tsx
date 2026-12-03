// «تحديث بيانات الحساب والكتالوج» (brief §8): two arrows chasing each other (identical after half a turn) round a gold
// centre.
//   enter (once per visit) → half a turn that settles (≤ 460 ms).
//   press (her refresh)    → a soft push back against the turn (110 ms).
//   loading                → after a short grace, turning at one turn per 900 ms, only while her request runs (the
//                            only loop of these icons with the alerts' waiting breath); it stops when it ends, when the
//                            app goes to the background or the screen is left.
//   done                   → the arrows finish on the next half turn, fade back and a check is drawn in the centre, held,
//                            then rest (≤ 440 ms of motion). A request faster than the grace: one half turn, then the check.
//   failed                 → the arrows stop with a small recoil and the centre turns into a red warning for a moment;
//                            the row says it failed and that pressing it again retries.
//   reduced motion         → no turning: dimmed while loading, then the still check or warning.
import React, { useEffect, useRef } from "react";
import { Circle, Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { dash, familyStroke } from "./glyphs";
import { refresh } from "./glyphs-account";
import { accountTiming, type RefreshState } from "./account-states";
import { IconFrame, Part, ease, forever, glide, halt, later, linear, sequence } from "./parts";
import { holdStill, release, useLatest, useRowIcon, type RowIconProps } from "./account-kit";

const Check = Animated.createAnimatedComponent(Path);

export function RefreshIcon(props: RowIconProps & { state: RefreshState }) {
  const { size = 20, color, halo, state, testID } = props;
  const palette = usePalette();
  const turn = useSharedValue(0);
  const arrows = useSharedValue(1);
  const centre = useSharedValue(1);
  const check = useSharedValue(0);
  const warn = useSharedValue(0);
  const all = [turn, arrows, centre, check, warn];
  const started = useRef(0);
  const stateNow = useLatest(state);
  const { reduced, active, when, timers } = useRowIcon(props, {
    pre: () => { halt(...all); turn.set(-180); arrows.set(0.4); },
    enter: (delay) => {
      halt(...all);
      arrows.set(later(delay, ease(1, 200)));
      turn.set(later(delay, sequence(ease(6, 380), ease(0, 80))));
    },
    rest: () => {
      halt(...all);
      turn.set(0);
      arrows.set(1);
      centre.set(1); check.set(0); warn.set(0);
    },
    // The push belongs to her real refresh (the state below); a press alone only gives way a little.
    press: () => { if (stateNow.current.phase !== "loading") { halt(turn); turn.set(ease(-10, 110)); } },
    release: () => { if (stateNow.current.phase !== "loading") turn.set(ease(0, release)); },
  }, 460);

  /** Stops on the next half turn (the pose is the same), proportionally quick. A request that answered within the
   *  grace never turned: it gets one half turn. */
  const stopTurning = () => {
    const now = turn.get();
    const fast = Date.now() - started.current < accountTiming.refreshGrace + 40;
    const target = Math.ceil((now + 1) / 180) * 180 + (fast ? 180 : 0);
    halt(turn);
    turn.set(ease(target, Math.min(320, Math.max(160, (target - now) * 1.6))));
    return target;
  };

  useEffect(() => {
    if (!state.seq) return;
    if (reduced) {
      halt(...all);
      turn.set(0);
      if (state.motion === "push") { arrows.set(0.5); return; }
      arrows.set(1);
      if (state.motion === "success") holdStill(timers, accountTiming.hold + 300, () => { centre.set(0); check.set(1); }, () => { centre.set(1); check.set(0); });
      if (state.motion === "failure") holdStill(timers, accountTiming.problem, () => { centre.set(0); warn.set(1); }, () => { centre.set(1); warn.set(0); });
      return;
    }
    when(() => {
      timers.clear();
      switch (state.motion) {
        case "push": {
          started.current = Date.now();
          halt(...all);
          centre.set(1); check.set(0); warn.set(0); arrows.set(1);
          const from = turn.get() % 180;
          turn.set(from);
          // A soft push back, then turning only if the request is still running after the grace.
          turn.set(sequence(ease(from - 15, 110), later(accountTiming.refreshGrace - 110 > 0 ? accountTiming.refreshGrace - 110 : 0,
            forever(linear(from + 345, accountTiming.refreshTurn)))));
          break;
        }
        case "success":
          stopTurning();
          arrows.set(sequence(ease(0.35, 160), later(accountTiming.hold, ease(1, 200))));
          centre.set(ease(0, 120));
          check.set(later(100, sequence(ease(1, 260), later(accountTiming.hold - 160, ease(0, 180)))));
          timers.after(100 + 260 + accountTiming.hold, () => { centre.set(ease(1, 200)); });
          break;
        case "failure": {
          const at = stopTurning();
          turn.set(sequence(ease(at, 160), glide(at - 10, 90), ease(at, 160)));
          centre.set(ease(0, 120));
          warn.set(sequence(ease(1, 180), later(accountTiming.problem, ease(0, 220))));
          timers.after(180 + accountTiming.problem, () => { centre.set(ease(1, 200)); });
          break;
        }
        default:
          break;
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.seq, reduced]);

  // The loop never outlives her request, the screen or the app in front.
  useEffect(() => {
    if (state.phase === "loading" && active && !reduced) return;
    if (state.phase === "loading") { halt(turn); turn.set(0); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, active, reduced]);
  useEffect(() => () => halt(turn), [turn]);

  const turnStyle = useAnimatedStyle(() => ({ opacity: arrows.get(), transform: [{ rotate: `${turn.get()}deg` }] }));
  const centreStyle = useAnimatedStyle(() => ({ opacity: centre.get(), transform: [{ scale: 0.6 + 0.4 * centre.get() }] }));
  const checkDash = dash(refresh.checkLength);
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: checkDash.hidden * (1 - check.get()), opacity: Math.min(1, check.get() * 6) }));
  const warnStyle = useAnimatedStyle(() => ({ opacity: warn.get(), transform: [{ scale: 0.7 + 0.3 * warn.get() }] }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin="50% 50%" style={turnStyle}>
        <Path d={refresh.arrows} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round" />
      </Part>
      <Part size={size} origin="50% 50%" style={centreStyle}>
        <Circle cx={refresh.centre.cx} cy={refresh.centre.cy} r={refresh.centre.r} fill={palette.gold} />
      </Part>
      <Part size={size}>
        <Check d={refresh.check} stroke={palette.success} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={checkDash.array} strokeDashoffset={checkDash.hidden} animatedProps={checkProps} />
      </Part>
      <Part size={size} origin="50% 50%" style={warnStyle}>
        <Circle cx={12} cy={12} r={4.6} fill={halo} />
        <Path d={refresh.warning.bar} stroke={palette.danger} strokeWidth={familyStroke} strokeLinecap="round" />
        <Circle cx={refresh.warning.dot.cx} cy={refresh.warning.dot.cy} r={refresh.warning.dot.r} fill={palette.danger} />
      </Part>
    </IconFrame>
  );
}
