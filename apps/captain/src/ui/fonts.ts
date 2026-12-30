import { Platform } from "react-native";
import type { Face } from "./face";

/** Loaded before the first frame, while the splash covers the wait. */
export const fontFiles: Record<Face, number> = {
  Arabic: require("../../assets/fonts/Alexandria-Regular.ttf"),
  ArabicSemi: require("../../assets/fonts/Alexandria-SemiBold.ttf"),
  ArabicBold: require("../../assets/fonts/Alexandria-Bold.ttf"),
  ArabicHeavy: require("../../assets/fonts/Alexandria-ExtraBold.ttf"),
};

/** A phone looks elsewhere by itself for a letter that a face lacks; a browser needs the others spelled out. */
export const family = (face: Face) => (Platform.OS === "web" ? `${face}, Roboto, "Segoe UI", "Noto Sans", Arial, sans-serif` : face);
