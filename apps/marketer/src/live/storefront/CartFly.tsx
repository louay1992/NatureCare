import React, { useEffect } from "react";
import { StyleSheet } from "react-native";
import { CatalogueImage as Image } from "../imageCache/CatalogueImage";
import { ShoppingBag } from "lucide-react-native";
import Animated, { useAnimatedStyle, useSharedValue, Easing, ReduceMotion } from "react-native-reanimated";
import { landTiming } from "@naturecare/ui/src/landTiming";
import { usePalette } from "../../design/Theme";
import { bagHints } from "../../design/icons";
import { useReducedMotionSetting } from "../../design/motion";
import type { CartOrigin } from "../screens/Product";
import { cartBeat, cartFlight, useCartFlight } from "./cartFlight";

export type CartFlight = { origin: CartOrigin; x: number; y: number };
export function CartFly({ flight, done }: { flight: CartFlight; done: () => void }) {
  const color = usePalette();
  const reduce = useReducedMotionSetting();
  const progress = useSharedValue(0);
  useEffect(() => {
    if (reduce) { done(); return; }
    // Landed on the cart, and taken away, even if the phone never reports the flight's end.
    return landTiming(progress, 1, { duration: 420, easing: Easing.inOut(Easing.cubic), reduceMotion: ReduceMotion.System }, done);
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
    {flight.origin.uri ? <Image loading="eager" source={flight.origin.uri} style={StyleSheet.absoluteFill} contentFit="cover" />
      : <ShoppingBag color={color.brand} size={28} />}
  </Animated.View>;
}
/** One pulse of the cart, and the animated bag receives the product (a landing, or the pulse alone). */
export function pulseCart() {
  cartBeat.pulse();
  bagHints.emit({ type: "landed", at: Date.now() });
}
const landed = () => { cartFlight.end(); pulseCart(); };

/** Draws the cart's current flight (cartFlight); its landing ends it and pulses the cart once. Only this layer renders
 *  when a flight starts or lands. */
export function CartFlightLayer() {
  const flight = useCartFlight();
  // A flight cut short by leaving (the app's root unmounting) does not come back on the next visit.
  useEffect(() => () => cartFlight.end(), []);
  return flight ? <CartFly key={flight.id} flight={flight} done={landed} /> : null;
}

const styles = StyleSheet.create({
  thumbnail: { position: "absolute", zIndex: 90, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center" },
});
