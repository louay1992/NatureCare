import React from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInUp, FadeOutDown, ReduceMotion } from "react-native-reanimated";
import { ChevronsDown } from "lucide-react-native";
import { Txt } from "../../../design/kit";
import { font, radius, space } from "../../../design/tokens";
import { themedStyles, usePalette } from "../../../design/Theme";
import { rtlRow } from "../../storefront/controls";

/** A short toast that rises from the bottom when the cord lands and tells the buyer what the gold weight does. */
export function PullToast({ message }: { message: string }) {
  const color = usePalette();
  const styles = useStyles();
  return (
    <Animated.View pointerEvents="none" entering={FadeInUp.duration(280).reduceMotion(ReduceMotion.System)} exiting={FadeOutDown.duration(200).reduceMotion(ReduceMotion.System)}
      style={styles.wrap}>
      <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.toast}>
        <View style={styles.icon}><ChevronsDown size={18} color={color.heroFrom} aria-hidden /></View>
        <Txt kind="small" tone="onHero" style={styles.text}>{message}</Txt>
      </View>
    </Animated.View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  wrap: { position: "absolute", left: space.lg, right: space.lg, bottom: space.lg, alignItems: "center", zIndex: 20 },
  toast: { ...rtlRow, gap: space.sm, paddingVertical: space.sm, paddingRight: space.md, paddingLeft: space.sm, borderRadius: radius.pill, backgroundColor: color.heroFrom,
    shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: color.gold },
  text: { fontFamily: font.bold },
}));
