// «تخصيص بطاقات الرئيسية» (brief §8): four cards, the family's tint (no gold at rest: gold marks a chosen slot only).
//   enter (once per visit) → the cards lift into place one after another on the family's stagger (0, 80, 140, 200 ms),
//                            starting top-right (where Arabic reading starts) and going round (≤ 440 ms).
//   press                  → the cards dip together and come back (a press is never staggered).
//   reduced motion         → still.
// Inside the customisation (CardSlotsMark): one slot per card in her real order, filled while chosen. Choosing,
// unchoosing or moving a card lifts the slots that really changed, on the family's stagger, and settles them; discarding
// or undoing lifts them back to what is applied. Nothing moves that did not change. The first chosen slot is gold.
import React, { useEffect, useRef } from "react";
import { Rect } from "react-native-svg";
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import { usePalette } from "../Theme";
import { familyStroke, tintOpacity } from "./glyphs";
import { cardSlots as slotDrawing, grid } from "./glyphs-account";
import { cardSlots, liftedSlots } from "./account-states";
import { IconFrame, Part, ease, halt, later, sequence } from "./parts";
import { press, release, useRowIcon, type RowIconProps } from "./account-kit";
import { staggerDelay } from "./tokens";
import { useIconMotion } from "./runtime";

function Cell({ size, value, shown, x, y, color, fill, fillOpacity }: {
  size: number; value: SharedValue<number>; shown: SharedValue<number>; x: number; y: number; color: string; fill: string; fillOpacity: number;
}) {
  const style = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ scale: value.get() }] }));
  const origin = `${((x + grid.size / 2) / 24) * 100}% ${((y + grid.size / 2) / 24) * 100}%`;
  return <Part size={size} origin={origin} style={style}>
    <Rect x={x} y={y} width={grid.size} height={grid.size} rx={grid.corner} stroke={color} strokeWidth={familyStroke} fill={fill} fillOpacity={fillOpacity} />
  </Part>;
}

export function GridIcon(props: RowIconProps) {
  const { size = 20, color, testID } = props;
  const cells = [useSharedValue(1), useSharedValue(1), useSharedValue(1), useSharedValue(1)];
  const shown = [useSharedValue(1), useSharedValue(1), useSharedValue(1), useSharedValue(1)];
  useRowIcon(props, {
    pre: () => { halt(...cells, ...shown); cells.forEach((c) => c.set(0.85)); shown.forEach((s) => s.set(0)); },
    enter: (delay) => {
      halt(...cells, ...shown);
      // Top-right first (reading start), then round on the family's stagger, 240 ms each (the last ends at 440 ms).
      cells.forEach((cell, i) => {
        shown[i].set(later(delay + staggerDelay(i), ease(1, 150)));
        cell.set(later(delay + staggerDelay(i), sequence(ease(1.06, 150), ease(1, 90))));
      });
    },
    rest: () => { halt(...cells, ...shown); cells.forEach((c) => c.set(1)); shown.forEach((s) => s.set(1)); },
    press: () => { halt(...cells); cells.forEach((cell) => cell.set(ease(0.9, press))); },
    release: () => { cells.forEach((cell) => cell.set(ease(1, release))); },
  }, 440);
  return (
    <IconFrame size={size} testID={testID}>
      {grid.cells.map(([x, y], i) => <Cell key={i} size={size} value={cells[i]} shown={shown[i]} x={x} y={y} color={color}
        fill={color} fillOpacity={tintOpacity} />)}
    </IconFrame>
  );
}

const SlotRect = Animated.createAnimatedComponent(Rect);

/** The mark inside «تخصيص بطاقات الرئيسية»: her cards as slots, in her order, filled while chosen. One layer (the
 *  slots lift with paint and geometry props), so the sheet stays light. */
export function CardSlotsMark({ chosen, all, size = 30, color, testID = "brand-card-slots" }: {
  chosen: readonly string[]; all: readonly string[]; size?: number; color: string; testID?: string;
}) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const slots = cardSlots(chosen, all).slice(0, slotDrawing.slots.length);
  const lifts = [useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  const previous = useRef(chosen);
  useEffect(() => {
    const changed = liftedSlots(previous.current, chosen, all);
    previous.current = chosen;
    if (!changed.length || reduced || !active) return;
    changed.forEach((index, order) => {
      const lift = lifts[index];
      if (!lift) return;
      halt(lift);
      // The family's stagger (0, 80, 140 ms; further slots move with the third), 300 ms each: the group ends by 440 ms.
      lift.set(later(staggerDelay(Math.min(order, 2)), sequence(ease(1, 120), ease(0, 180))));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen.join("|"), reduced, active]);
  const w = slotDrawing.width, h = slotDrawing.height;
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size}>
        {slotDrawing.slots.slice(0, all.length).map(([x, y], i) => <Slot key={i} lift={lifts[i]} x={x} y={y} w={w} h={h} color={color}
          fill={slots[i]?.chosen ? (i === 0 ? palette.gold : color) : "none"} fillOpacity={i === 0 ? 0.8 : 0.22} />)}
      </Part>
    </IconFrame>
  );
}

function Slot({ lift, x, y, w, h, color, fill, fillOpacity }: { lift: SharedValue<number>; x: number; y: number; w: number; h: number; color: string; fill: string; fillOpacity: number }) {
  // A lifted slot rises 1.2 units and grows 8 %, about its own centre (geometry props animate on native and the web).
  const props = useAnimatedProps(() => {
    const t = lift.get(), grow = 0.08 * t;
    return { x: x - (w * grow) / 2, y: y - 1.2 * t - (h * grow) / 2, width: w * (1 + grow), height: h * (1 + grow) };
  });
  return <SlotRect x={x} y={y} width={w} height={h} rx={slotDrawing.corner} stroke={color} strokeWidth={slotDrawing.stroke}
    fill={fill} fillOpacity={fill === "none" ? 0 : fillOpacity} animatedProps={props} />;
}
