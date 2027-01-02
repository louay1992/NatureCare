import React, { useLayoutEffect, useState, type ComponentProps } from "react";
import { Platform, View, StyleSheet } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
  interpolate,
  type SharedValue,
} from "react-native-reanimated";
import { useJasmine } from "../Theme";
import { Txt } from "../kit";
import { useReducedMotionSetting } from "../motion";
import { quantityColumns } from "./values";
type Props = Omit<ComponentProps<typeof Txt>, "children"> & { value: number };
export function Count({
  children,
}: {
  children: React.ReactElement<ComponentProps<typeof Txt>>;
}) {
  const { children: value, ...label } = children.props;
  if (Platform.OS === "web" || typeof value !== "number") return children;
  return <NativeCount value={value} {...label} />;
}
function NativeCount({ value, ...label }: Props) {
  const jasmine = useJasmine(),
    quiet = useReducedMotionSetting();
  const [change, remember] = useState({ previous: value, value });
  const progress = useSharedValue(1);
  if (change.value !== value) remember({ previous: change.value, value });
  const before = change.previous;
  useLayoutEffect(() => {
    if (quiet || value === before) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(
      withTiming(1, {
        duration: jasmine ? 294 : 244,
        easing: Easing.bezier(0.24, 0.7, 0.25, 1),
      }),
    );
  }, [value, before, progress, jasmine, quiet]);
  const { style, ...text } = label;
  const flattened = StyleSheet.flatten(style);
  return (
    <View
      accessible
      accessibilityLabel={String(value)}
      style={{
        minWidth: flattened?.minWidth,
        overflow: "hidden",
        flexDirection: "row",
        direction: "ltr",
        justifyContent: "center",
      }}
    >
      {quantityColumns(before, value).map(({ prev, digit, place, changed }) => (
        <Column
          key={place}
          {...{ prev, digit, changed, progress }}
          direction={Math.sign(value - before)}
          label={{ ...text, style: [style, { minWidth: 0 }] }}
        />
      ))}
    </View>
  );
}
function Column({
  progress,
  digit,
  prev,
  direction,
  changed,
  label,
}: {
  progress: SharedValue<number>;
  digit: string;
  prev?: string;
  direction: number;
  changed: boolean;
  label: Omit<Props, "value">;
}) {
  const rise = useAnimatedStyle(() => ({
    opacity: changed ? 0.34 + 0.66 * progress.get() : 1,
    transform: [
      {
        translateY: changed
          ? direction *
            interpolate(progress.get(), [0, 0.76, 1], [22, -0.88, 0])
          : 0,
      },
    ],
  }));
  const leave = useAnimatedStyle(() => ({
    opacity: 1 - progress.get(),
    transform: [{ translateY: -22 * direction * progress.get() }],
  }));
  return (
    <View importantForAccessibility="no-hide-descendants">
      <Animated.View style={rise}>
        <Txt {...label}>{digit}</Txt>
      </Animated.View>
      {changed && prev && (
        <Animated.View style={[StyleSheet.absoluteFill, leave]}>
          <Txt {...label}>{prev}</Txt>
        </Animated.View>
      )}
    </View>
  );
}
