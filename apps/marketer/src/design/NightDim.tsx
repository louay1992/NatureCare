import React from "react";
import { StyleSheet, View } from "react-native";
import { isDark } from "./palettes";
import { useThemeName } from "./Theme";

// Product photos are shot on light backgrounds; on the night theme's dark cards they glare. A light veil over
// the photo (night theme only) keeps them readable without changing the picture itself.
export function NightDim() {
  if (!isDark(useThemeName())) return null;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.14)" }]} />;
}
