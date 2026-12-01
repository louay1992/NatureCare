import React from "react";
import { Heart, Search, SlidersHorizontal, Wallet, ReceiptText, ArrowDownToLine, Download, RefreshCw, LockKeyhole, type LucideIcon, type LucideProps } from "lucide-react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { ReduceMotion } from "./motion";

export function MotionIcon({ icon: Icon, pressed = false, selected = false, ...props }: {
  icon: LucideIcon;
  pressed?: boolean;
  selected?: boolean;
} & LucideProps) {
  const heart = Icon === Heart, searching = Icon === Search || Icon === SlidersHorizontal;
  const money = Icon === Wallet || Icon === ReceiptText, download = Icon === ArrowDownToLine || Icon === Download;
  const turn = Icon === RefreshCw, lock = Icon === LockKeyhole;
  const style = useAnimatedStyle(() => {
    const transition = { duration: pressed ? 100 : 190, reduceMotion: ReduceMotion.System };
    return { transform: [
      { scale: withTiming(pressed ? (heart ? 1.15 : 0.94) : selected ? 1.06 : 1, transition) },
      { translateY: withTiming(pressed ? download ? 3 : money ? -2 : 0 : 0, transition) },
      { translateX: withTiming(pressed && searching ? -2 : 0, transition) },
      { rotate: withTiming(pressed ? turn ? "-38deg" : lock ? "-7deg" : "0deg" : "0deg", transition) },
    ] };
  }, [heart, searching, money, download, turn, lock, pressed, selected]);
  return (
    <Animated.View accessible={false} pointerEvents="none" style={style}>
      <Icon {...props} />
    </Animated.View>
  );
}
