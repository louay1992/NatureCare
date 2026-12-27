// A single drawing surface, without per-frame changes to accessible views.
// Older binaries and non-Android phones keep the local HTML renderer.
import React, { useMemo } from "react";
import { Platform, StyleSheet, type ViewProps } from "react-native";
import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { Plate } from "./sceneModel";

const PlateView = Platform.OS === "android" && requireOptionalNativeModule("NatureCarePlusPlate")
  ? requireNativeView<ViewProps & {scene: number[]}>("NatureCarePlusPlate")
  : null;

function Stars({options}: {options: Plate}) {
  const {live, reduce, tap, x, y, replay} = options;
  const scene = useMemo(() => [Number(live), Number(reduce), tap, x, y, replay], [live, reduce, tap, x, y, replay]);
  return PlateView && <PlateView scene={scene} style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}/>;
}

export const NativeStars = PlateView ? Stars : null;
