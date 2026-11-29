import React, { useEffect } from "react";
import type { LucideProps } from "lucide-react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { timing } from "./motion";

export function ToggleIcon({ first: First, second: Second, active, size = 20, ...props }: {
  first: React.ComponentType<LucideProps>; second: React.ComponentType<LucideProps>; active: boolean;
} & LucideProps) {
  const progress = useSharedValue(active ? 1 : 0);
  useEffect(() => { progress.set(timing(active ? 1 : 0, 200)); }, [active, progress]);
  const from = useAnimatedStyle(() => ({
    opacity: 1 - progress.value,
    transform: [{ rotate: `${-35 * progress.value}deg` }, { scale: 1 - 0.25 * progress.value }],
  }));
  const to = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ rotate: `${35 * (1 - progress.value)}deg` }, { scale: 0.75 + 0.25 * progress.value }],
  }));
  return <Animated.View pointerEvents="none" accessible={false} style={{ width: size, height: size }}>
    <Animated.View style={[{ position: "absolute" }, from]}><First size={size} {...props} /></Animated.View>
    <Animated.View style={[{ position: "absolute" }, to]}><Second size={size} {...props} /></Animated.View>
  </Animated.View>;
}

const PlayGlyph = ({ size = 20, color }: LucideProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path fill={color} d="M8 4.75a.75.75 0 0 0-1.15.64v13.22c0 .6.67.96 1.17.64l10.5-6.62a.75.75 0 0 0 0-1.27z" /></Svg>
);
const PauseGlyph = ({ size = 20, color }: LucideProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path fill={color} d="M7 5h3v14H7zM14 5h3v14h-3z" /></Svg>
);

export function PlaybackIcon({ playing, ink }: { playing: boolean; ink: string }) {
  return <ToggleIcon first={PlayGlyph} second={PauseGlyph} active={playing} color={ink} />;
}
