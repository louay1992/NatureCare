import React, { useEffect } from "react";
import Svg, { Circle, Path } from "react-native-svg";
import Animated, { useAnimatedProps, useSharedValue } from "react-native-reanimated";
import { timing } from "./motion";
import { usePalette } from "./Theme";

const Ring = Animated.createAnimatedComponent(Circle);
const Tick = Animated.createAnimatedComponent(Path);
export function SuccessCheck({ size = 32, ink }: { size?: number; ink?: string }) {
  const color = usePalette();
  const progress = useSharedValue(0);
  useEffect(() => { progress.set(timing(1, 470)); }, [progress]);
  const ring = useAnimatedProps(() => ({ strokeDashoffset: 101 * (1 - Math.min(1, progress.get() * 2)) }));
  const tick = useAnimatedProps(() => ({ strokeDashoffset: 27 * (1 - Math.max(0, progress.get() * 2 - 1)) }));
  return <Svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
    <Ring cx={20} cy={20} r={16} stroke={ink ?? color.success} strokeWidth={2.5} fill="none"
      strokeDasharray="101" animatedProps={ring} />
    <Tick d="M12 20 L18 26 L29 14" stroke={ink ?? color.success} strokeWidth={3} fill="none"
      strokeLinecap="round" strokeLinejoin="round" strokeDasharray="27" animatedProps={tick} />
  </Svg>;
}
