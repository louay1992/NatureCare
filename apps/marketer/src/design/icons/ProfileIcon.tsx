// «الملف والأمان» (brief §8): a user outline that forms; a lock badge only while a lock of this phone is really on (the
// app lock, the wallet lock or the check before paying from her balance). A saved sign-in with the fingerprint is not a
// lock of the phone and shows no badge. The badge is solid with a keyhole, readable at 20 dp. Text is classic's.
//   enter (once per visit) → the head settles, the shoulders are drawn from the centre outwards; the badge, if any,
//                            comes after with its shackle shutting (≤ 540 ms).
//   press                  → the head nods (110 / 170 ms).
//   protection turned on   → the badge appears and its shackle drops shut (≤ 360 ms).
//   protection turned off  → the shackle lifts and the badge goes (≤ 360 ms).
//   No badge, and no motion suggesting one, while nothing protects the account. Reduced motion: the badge still.
import React, { useEffect, useRef } from "react";
import { Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { dash, familyStroke, tintOpacity } from "./glyphs";
import { profile } from "./glyphs-account";
import { profileMotion } from "./account-states";
import { IconFrame, Part, ease, glide, halt, later, sequence } from "./parts";
import { press, release, useLatest, useRowIcon, type RowIconProps } from "./account-kit";

const Drawn = Animated.createAnimatedComponent(Path);

export function ProfileIcon(props: RowIconProps & { secured?: boolean }) {
  const { size = 20, color, halo, secured = false, testID } = props;
  const head = useSharedValue(1);
  const nod = useSharedValue(0);
  const shoulders = useSharedValue(1);
  const badge = useSharedValue(secured ? 1 : 0);
  const shackle = useSharedValue(0);
  const all = [head, nod, shoulders, badge, shackle];
  const securedNow = useLatest(secured);
  const { reduced, when } = useRowIcon(props, {
    pre: () => { halt(...all); head.set(0.9); shoulders.set(0); badge.set(0); shackle.set(0); nod.set(0); },
    enter: (delay) => {
      halt(...all);
      head.set(later(delay, ease(1, 260)));
      shoulders.set(later(delay + 80, ease(1, 300)));
      if (securedNow.current) {
        badge.set(later(delay + 300, ease(1, 160)));
        shackle.set(-1.4);
        shackle.set(later(delay + 340, ease(0, 200)));
      }
    },
    rest: () => { halt(...all); head.set(1); nod.set(0); shoulders.set(1); badge.set(securedNow.current ? 1 : 0); shackle.set(0); },
    press: () => { halt(nod); nod.set(ease(0.6, press)); },
    release: () => { nod.set(ease(0, release)); },
  }, 540);

  const previous = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    const motion = profileMotion(previous.current, secured);
    previous.current = secured;
    if (motion === "none") return;
    if (reduced) { halt(badge, shackle); badge.set(secured ? 1 : 0); shackle.set(0); return; }
    when(() => {
      halt(badge, shackle);
      if (motion === "lock") {
        badge.set(ease(1, 160));
        shackle.set(-1.4);
        shackle.set(later(100, sequence(ease(0, 180), glide(0, 60))));
      } else {
        shackle.set(ease(-1.4, 160));
        badge.set(later(140, ease(0, 200)));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secured, reduced]);

  const headStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (nod.get() * size) / 24 }, { scale: head.get() }] }));
  const shoulderDash = dash(profile.shoulderLength);
  const shoulderProps = useAnimatedProps(() => ({ strokeDashoffset: shoulderDash.hidden * (1 - shoulders.get()), opacity: Math.min(1, shoulders.get() * 8) }));
  const fillProps = useAnimatedProps(() => ({ opacity: shoulders.get() }));
  const haloProps = useAnimatedProps(() => ({ opacity: badge.get() }));
  const bodyStyle = useAnimatedStyle(() => ({ opacity: badge.get(), transform: [{ scale: 0.7 + 0.3 * badge.get() }] }));
  const shackleStyle = useAnimatedStyle(() => ({ opacity: badge.get(), transform: [{ translateY: (shackle.get() * size) / 24 }, { scale: 0.7 + 0.3 * badge.get() }] }));
  const l = profile.lock;
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size}>
        <Drawn d={profile.shouldersFill} fill={color} fillOpacity={tintOpacity} animatedProps={fillProps} />
        {profile.shoulders.map((d) => <Drawn key={d} d={d} stroke={color} strokeWidth={familyStroke} strokeLinecap="round"
          strokeDasharray={shoulderDash.array} strokeDashoffset={0} animatedProps={shoulderProps} />)}
        {/* The badge's halo (it never reaches the head), covering the shackle shut or lifted. */}
        <Drawn d={l.halo} stroke={halo} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill={halo} animatedProps={haloProps} />
      </Part>
      <Part size={size} origin={profile.neck} style={headStyle}>
        <Path d={profile.head} stroke={color} strokeWidth={familyStroke} fill={color} fillOpacity={tintOpacity} />
      </Part>
      {/* The badge exists only for a real protection (or while it leaves after one was turned off). */}
      <Part size={size} origin={l.origin} style={shackleStyle}>
        <Path d={l.shackle} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      </Part>
      <Part size={size} origin={l.origin} style={bodyStyle}>
        <Path d={l.body} stroke={color} strokeWidth={1.2} strokeLinejoin="round" fill={color} />
        <Path d={l.keyhole} stroke={halo} strokeWidth={1.1} strokeLinecap="round" fill={halo} />
      </Part>
    </IconFrame>
  );
}
