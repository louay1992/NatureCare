// The product on its way from its place to the cart: its picture along an arc, small and gone as it arrives.
import React, { useEffect, useRef } from "react";
import { Animated } from "react-native";
import { ease, landRun, leaf, useLeaf, Picture } from "@naturecare/ui";
import { duration, native } from "@naturecare/ui/src/motion";
import { useAnimatedValue } from "../animation";
import type { Rect } from "./Products";
import { pictureOf } from "./parts";

const MS = duration.screen, SIZE = 50;

export function Flight({ from, to, image, label, onEnd }: { from: Rect; to: Rect; image?: string | null; /** Its name, for the picture of its kind. */ label: string; onEnd: () => void }) {
  const c = useLeaf(), t = useAnimatedValue(0);
  // The page draws again while it flies: neither its start nor its end may follow that. Only the one that lands takes itself away.
  const end = useRef(onEnd);
  useEffect(() => { end.current = onEnd; }, [onEnd]);
  useEffect(() => landRun(Animated.timing(t, { toValue: 1, duration: MS, easing: ease.inOut, useNativeDriver: native }), () => end.current(), MS), [t]);
  const sx = from.x + from.width / 2 - SIZE / 2, sy = from.y + from.height / 2 - SIZE / 2, ex = to.x + to.width / 2 - SIZE / 2, ey = to.y + to.height / 2 - SIZE / 2;
  const lift = Math.min(120, Math.abs(ex - sx) / 2 + 50);
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0, width: SIZE, height: SIZE, overflow: "hidden", backgroundColor: c.tint, zIndex: 1000, elevation: 12,
      opacity: t.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
      transform: [
        { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [sx, ex] }) },
        { translateY: t.interpolate({ inputRange: [0, 0.4, 1], outputRange: [sy, Math.min(sy, ey) - lift, ey] }) },
        { scale: t.interpolate({ inputRange: [0, 0.2, 1], outputRange: [1, 1.05, 0.3] }) },
      ] }, leaf("tile")]}>
      <Picture source={pictureOf(image, label)} style={{ width: SIZE, height: SIZE }} />
    </Animated.View>
  );
}
