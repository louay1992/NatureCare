// «طلبات القبض» (brief §8): a receipt whose right-aligned lines are drawn one after another, from the right edge
// leftwards (Arabic reading order; the glyph itself is not mirrored).
//   enter (once per visit)   → the paper settles and its lines are drawn in sequence (≤ 460 ms).
//   press                    → the foot of the paper lifts a little and comes back (110 / 170 ms). No redraw.
//   inside the pickups (PickupStateMark), from the request as the server sent it. Opening, it hands off from its
//   container: on the detail sheet it starts as the sheet stands (60 ms of overlap); on the paid receipt its check
//   lands with the paper (the paper's 700 ms entrance carries the drawing, the check is its accent):
//     waiting   → the first line drawn, the second half-way: it is on its way.
//     approved  → every line drawn: assigned and being carried out.
//     executed  → the last line gives way to a drawn check, only for a request that is really paid.
//     failed    → the lines retract and a short cross is drawn (refused).
//     cancelled → the lines retract and the paper goes faint (she cancelled it).
//   A change of stage while it is open redraws only what differs (≤ 440 ms). Never a check for an unconfirmed request.
//   reduced motion           → each stage shown still.
import React, { useEffect, useRef } from "react";
import { Path } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { dash, familyStroke, tintOpacity } from "./glyphs";
import { receipt } from "./glyphs-account";
import { accountTiming, receiptPose, type PickupStage, type ReceiptPose } from "./account-states";
import { IconFrame, Part, ease, halt, later, sequence } from "./parts";
import { press, release, useRowIcon, type RowIconProps } from "./account-kit";
import { useIconMotion } from "./runtime";

const Line = Animated.createAnimatedComponent(Path);

function useDrawn(value: SharedValue<number>, length: number) {
  const d = dash(length);
  return useAnimatedProps(() => ({ strokeDashoffset: d.hidden * (1 - value.get()), opacity: Math.min(1, value.get() * 8) }));
}

/** The paper and its parts, each drawn by its own progress (0–1). */
function ReceiptDrawing({ size, color, lines, check, cross, paper, lift, testID }: {
  size: number; color: string; lines: SharedValue<number>[]; check: SharedValue<number>; cross: SharedValue<number>;
  paper: SharedValue<number>; lift: SharedValue<number>; testID?: string;
}) {
  const palette = usePalette();
  const l0 = useDrawn(lines[0], receipt.lineLengths[0]);
  const l1 = useDrawn(lines[1], receipt.lineLengths[1]);
  const l2 = useDrawn(lines[2], receipt.lineLengths[2]);
  const checkProps = useDrawn(check, receipt.checkLength);
  const crossProps = useDrawn(cross, receipt.crossLength);
  const paperStyle = useAnimatedStyle(() => ({ opacity: paper.get(), transform: [{ translateY: (-lift.get() * size) / 24 }] }));
  const lineDash = receipt.lineLengths.map((length) => dash(length));
  const props = [l0, l1, l2];
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} origin={receipt.foot} style={paperStyle}>
        <Path d={receipt.outline} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
        {receipt.lines.map((d, i) => <Line key={d} d={d} stroke={color} strokeWidth={familyStroke} strokeLinecap="round"
          strokeDasharray={lineDash[i].array} strokeDashoffset={0} animatedProps={props[i]} />)}
        <Line d={receipt.check} stroke={palette.success} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={dash(receipt.checkLength).array} strokeDashoffset={dash(receipt.checkLength).hidden} animatedProps={checkProps} />
        <Line d={receipt.cross} stroke={palette.danger} strokeWidth={2} strokeLinecap="round"
          strokeDasharray={dash(receipt.crossLength).array} strokeDashoffset={dash(receipt.crossLength).hidden} animatedProps={crossProps} />
      </Part>
    </IconFrame>
  );
}

function useReceiptValues(pose: ReceiptPose) {
  const lines = [useSharedValue(pose.lines[0]), useSharedValue(pose.lines[1]), useSharedValue(pose.lines[2])];
  const check = useSharedValue(pose.check);
  const cross = useSharedValue(pose.cross);
  const paper = useSharedValue(pose.outline);
  const lift = useSharedValue(0);
  const all = [...lines, check, cross, paper, lift];
  const set = (next: ReceiptPose) => {
    halt(...all);
    next.lines.forEach((value, i) => lines[i].set(value));
    check.set(next.check); cross.set(next.cross); paper.set(next.outline); lift.set(0);
  };
  return { lines, check, cross, paper, lift, all, set };
}

/** The «طلبات القبض» row. */
export function ReceiptIcon(props: RowIconProps) {
  const { size = 20, color, testID } = props;
  const rest = receiptPose("rest");
  const v = useReceiptValues(rest);
  useRowIcon(props, {
    pre: () => v.set({ ...rest, lines: [0, 0, 0] }),
    enter: (delay) => {
      halt(...v.all);
      // Right to left, line after line: 200 ms each, 70 ms apart, from 100 ms (the last ends at 440 ms).
      v.lines.forEach((line, i) => line.set(later(delay + 100 + i * 70, ease(1, 200))));
      v.lift.set(later(delay, sequence(ease(0.6, 100), ease(0, 200))));
    },
    rest: () => v.set(rest),
    press: () => { halt(v.lift); v.lift.set(ease(0.6, press)); },
    release: () => { v.lift.set(ease(0, release)); },
  }, 460);
  return <ReceiptDrawing size={size} color={color} lines={v.lines} check={v.check} cross={v.cross} paper={v.paper} lift={v.lift} testID={testID} />;
}

/** The stage of a pickup request inside «طلبات القبض» (the detail sheet). Draws its stage when it appears, and moves
 *  only what differs when the stage changes while it is open. */
export function PickupStateMark({ stage, size = 28, color, on = "sheet", testID = "brand-pickup-stage" }: {
  stage: PickupStage; size?: number; color: string; testID?: string;
  /** Where it stands: the detail sheet (drawn as it stands) or the paid receipt's paper (its check lands with it). */
  on?: "sheet" | "receipt";
}) {
  const { reduced, active } = useIconMotion();
  const target = receiptPose(stage);
  const v = useReceiptValues(reduced ? target : { ...target, lines: [0, 0, 0], check: 0, cross: 0 });
  const first = useRef(true);
  useEffect(() => {
    if (reduced || !active) { v.set(target); first.current = false; return; }
    halt(...v.all);
    // The lines first (right to left), then the stage's mark: a check only after the lines of a paid request. Opening,
    // it hands off from its container (on the paid receipt, the check ends as the paper lands: base + 180 + 260); a later
    // change of stage (a live cancel) redraws at once.
    const base = first.current ? (on === "receipt" ? accountTiming.receiptLand - 440 : accountTiming.sheetRise - 60) : 0;
    first.current = false;
    target.lines.forEach((value, i) => v.lines[i].set(later(base + i * 60, ease(value, 200))));
    v.paper.set(ease(target.outline, 200));
    v.check.set(target.check ? later(base + 180, ease(1, 260)) : ease(0, 140));
    v.cross.set(target.cross ? later(base + 160, ease(1, 240)) : ease(0, 140));
    // Re-run only when the stage really changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, reduced, active]);
  const all = useRef(v.all);
  useEffect(() => () => halt(...all.current), []);
  return <ReceiptDrawing size={size} color={color} lines={v.lines} check={v.check} cross={v.cross} paper={v.paper} lift={v.lift} testID={`${testID}-${stage}`} />;
}
