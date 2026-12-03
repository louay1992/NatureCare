// «تسجيل الخروج» (brief §8): a door with a gold knob and the arrow leaving it (the classic composition, not mirrored).
//   enter (once per visit) → the arrow slides out of the door into place (≤ 400 ms).
//   press                  → the arrow nudges out and the door gives way (110 / 170 ms); the confirmation opens at once.
//   asking                 → the arrow rests: nothing happens until she confirms.
//   leaving (confirmed)    → the arrow reaches the threshold and waits there while the sign-out runs.
//   left (signed out)      → the arrow goes on and fades as the door closes (a drawn line), ≤ 360 ms. Only after her
//                            confirmation and a sign-out that succeeded; the drawing itself never signs out. (On the
//                            phone the app usually moves to the sign-in screen at once; it never waits for this.)
//   failed                 → the arrow comes back from the threshold with a small recoil, the door edge reddens a moment.
//   reduced motion         → still poses: the arrow at rest, at the threshold, or the door closed.
import React, { useEffect } from "react";
import { Circle, Path } from "react-native-svg";
import Animated, { interpolateColor, useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { dash, familyStroke, tintOpacity } from "./glyphs";
import { logout } from "./glyphs-account";
import { accountTiming, type LogoutPhase } from "./account-states";
import { IconFrame, Part, ease, glide, halt, later, sequence } from "./parts";
import { press, release, useLatest, useRowIcon, type RowIconProps } from "./account-kit";

const Drawn = Animated.createAnimatedComponent(Path);
const THRESHOLD = 2;

export function LogoutIcon(props: RowIconProps & { phase?: LogoutPhase; seq?: number }) {
  const { size = 20, color, phase = "idle", seq = 0, testID } = props;
  const palette = usePalette();
  const arrow = useSharedValue(phase === "leaving" ? THRESHOLD : 0);
  const arrowShown = useSharedValue(phase === "left" ? 0 : 1);
  const door = useSharedValue(0);
  const closing = useSharedValue(phase === "left" ? 1 : 0);
  const alarm = useSharedValue(0);
  const all = [arrow, arrowShown, door, closing, alarm];
  const phaseNow = useLatest(phase);
  const still = () => {
    const p = phaseNow.current;
    halt(...all);
    arrow.set(p === "leaving" ? THRESHOLD : 0);
    arrowShown.set(p === "left" ? 0 : 1);
    door.set(0);
    closing.set(p === "left" ? 1 : 0);
    alarm.set(0);
  };
  const { reduced, when, timers } = useRowIcon(props, {
    pre: () => { halt(...all); arrow.set(-2.6); arrowShown.set(0); },
    enter: (delay) => {
      halt(...all);
      arrowShown.set(later(delay, ease(1, 160)));
      arrow.set(later(delay, ease(0, 400)));
    },
    rest: still,
    press: () => { if (phaseNow.current === "idle") { halt(arrow, door); arrow.set(ease(1.4, press)); door.set(ease(-0.4, press)); } },
    release: () => { if (phaseNow.current === "idle" || phaseNow.current === "asking") { arrow.set(ease(0, release)); door.set(ease(0, release)); } },
  }, 400);

  useEffect(() => {
    if (!seq) return;
    if (reduced) { still(); return; }
    when(() => {
      timers.clear();
      halt(...all);
      switch (phase) {
        case "asking":
        case "idle":
          arrow.set(ease(0, 200)); door.set(ease(0, 200)); arrowShown.set(ease(1, 160)); closing.set(ease(0, 160)); alarm.set(0);
          break;
        case "leaving":
          door.set(ease(0, 160));
          arrow.set(sequence(ease(THRESHOLD + 0.4, 200), ease(THRESHOLD, 120)));
          break;
        case "left":
          arrow.set(ease(THRESHOLD + 1.2, 220));
          arrowShown.set(later(60, ease(0, 180)));
          closing.set(later(120, ease(1, 240)));
          break;
        case "failed":
          arrow.set(sequence(glide(-0.8, 200), ease(0, 160)));
          alarm.set(sequence(ease(1, 140), later(accountTiming.problem - 300, ease(0, 260))));
          break;
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, reduced]);

  const arrowStyle = useAnimatedStyle(() => ({ opacity: arrowShown.get(), transform: [{ translateX: (arrow.get() * size) / 24 }] }));
  const doorStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (door.get() * size) / 24 }] }));
  const danger = palette.danger;
  const doorProps = useAnimatedProps(() => ({ stroke: interpolateColor(alarm.get(), [0, 1], [color, danger]) }));
  const closeDash = dash(logout.closingLength);
  const closeProps = useAnimatedProps(() => ({ strokeDashoffset: closeDash.hidden * (1 - closing.get()), opacity: Math.min(1, closing.get() * 6) }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} style={doorStyle}>
        <Drawn d={logout.door} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} animatedProps={doorProps} />
        <Circle cx={logout.knob.cx} cy={logout.knob.cy} r={logout.knob.r} fill={palette.gold} />
        <Drawn d={logout.closing} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeDasharray={closeDash.array}
          strokeDashoffset={closeDash.hidden} animatedProps={closeProps} />
      </Part>
      <Part size={size} style={arrowStyle}>
        <Path d={logout.arrow} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round" />
      </Part>
    </IconFrame>
  );
}
