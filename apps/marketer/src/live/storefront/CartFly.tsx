import React, { useEffect } from "react";
import { StyleSheet } from "react-native";
import { Image } from "expo-image";
import { ShoppingBag } from "lucide-react-native";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, Easing, ReduceMotion } from "react-native-reanimated";
import { usePalette } from "../../design/Theme";
import type { CartOrigin } from "../screens/Product";

export type CartFlight = { origin: CartOrigin; x: number; y: number };
export function CartFly({ flight, done }: { flight: CartFlight; done: () => void }) {
  const color = usePalette();
  const reduce = useReducedMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    if (reduce) { done(); return; }
    progress.set(withTiming(1, { duration: 420, easing: Easing.inOut(Easing.cubic),
      reduceMotion: ReduceMotion.System }, (finished) => { if (finished) runOnJS(done)(); }));
  }, [flight, progress, done, reduce]);
  const style = useAnimatedStyle(() => {
    const t = progress.get();
    return { transform: [
      { translateX: (flight.x - flight.origin.x) * t },
      { translateY: (flight.y - flight.origin.y) * t - Math.sin(Math.PI * t) * 90 },
      { scale: 1 - t * 0.7 },
    ], opacity: 1 - t * t };
  });
  if (reduce) return null;
  return <Animated.View testID="cart-flight" pointerEvents="none" accessible={false} style={[styles.thumbnail, {
    left: flight.origin.x, top: flight.origin.y, width: flight.origin.size, height: flight.origin.size,
    backgroundColor: color.brandSoft,
  }, style]}>
    {flight.origin.uri ? <Image source={flight.origin.uri} style={StyleSheet.absoluteFill} contentFit="cover" />
      : <ShoppingBag color={color.brand} size={28} />}
  </Animated.View>;
}
const styles = StyleSheet.create({
  thumbnail: { position: "absolute", zIndex: 90, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center" },
});
