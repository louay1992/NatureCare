// «الرصيد المتاح» (brief §8): a wallet whose clasp, hinged on its right edge, opens a little and closes.
//   enter (once per visit) → the body settles, the clasp opens a little and shuts (≤ 520 ms).
//   press                  → the clasp opens while the finger is down; it shuts on release (170 ms).
//   balance changed        → one pulse: the clasp opens, the body takes it in, the clasp shuts (≤ 430 ms). Only for a
//                            real change between two balances the server sent, and only while amounts are shown: hidden
//                            amounts give no hint of a change. The figures never count or move. Changes that arrive
//                            together give one pulse (at most one per accountTiming.burst).
//   reduced motion         → still; the amount beside it changes on its own.
import React, { useEffect, useRef } from "react";
import { Circle, Path } from "react-native-svg";
import { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { familyStroke, tintOpacity } from "./glyphs";
import { wallet } from "./glyphs-account";
import { balanceBeat, beatAllowed } from "./account-states";
import { IconFrame, Part, ease, glide, halt, later, sequence } from "./parts";
import { press, release, useRowIcon, type RowIconProps } from "./account-kit";

const OPEN = 0.56;

export function WalletIcon(props: RowIconProps & { balance?: number; hidden?: boolean }) {
  const { size = 20, color, halo, balance, hidden = false, testID } = props;
  const palette = usePalette();
  const lift = useSharedValue(0);
  const body = useSharedValue(1);
  const clasp = useSharedValue(1);
  const all = [lift, body, clasp];
  const { reduced, when } = useRowIcon(props, {
    pre: () => { halt(...all); body.set(0.94); clasp.set(OPEN); lift.set(0); },
    enter: (delay) => {
      halt(...all);
      body.set(later(delay, ease(1, 300)));
      // Open a little, then shut: 120 + 400 ms.
      clasp.set(later(delay, sequence(ease(OPEN, 120), later(80, glide(1, 320)))));
    },
    rest: () => { halt(...all); lift.set(0); body.set(1); clasp.set(1); },
    press: () => { halt(clasp); clasp.set(ease(0.7, press)); },
    release: () => { clasp.set(ease(1, release)); },
  }, 520);

  const seen = useRef<number | undefined>(undefined);
  const pulsed = useRef<number | undefined>(undefined);
  useEffect(() => {
    const beat = balanceBeat(seen.current, balance, hidden);
    seen.current = beat.seen;
    if (!beat.pulse || reduced) return;
    // Changes in one burst give one pulse (the long effect never restarts for the rest of them).
    const now = Date.now();
    if (!beatAllowed(pulsed.current, now)) return;
    pulsed.current = now;
    when(() => {
      halt(clasp, lift);
      clasp.set(sequence(ease(OPEN, 140), later(60, glide(1, 220))));
      lift.set(later(70, sequence(ease(0.7, 130), ease(0, 200))));
    });
    // `when` changes every render; the pulse follows the balance only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [balance, hidden, reduced]);

  const bodyStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (lift.get() * size) / 24 }, { scale: body.get() }] }));
  const claspStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (lift.get() * size) / 24 }, { scaleX: clasp.get() }] }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin="50% 80%" style={bodyStyle}>
        <Path d={wallet.note} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={wallet.body} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
      </Part>
      <Part size={size} origin={wallet.hinge} style={claspStyle}>
        <Path d={wallet.clasp} fill={halo} />
        <Path d={wallet.clasp} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={0.2} />
        <Circle cx={wallet.snap.cx} cy={wallet.snap.cy} r={wallet.snap.r} fill={palette.gold} />
      </Part>
    </IconFrame>
  );
}
