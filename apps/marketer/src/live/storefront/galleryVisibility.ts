import { Platform, StyleSheet, type ViewStyle } from "react-native";

// A zero-size ancestor makes FlashList measure its rows at zero height. With a
// large catalogue it then mounts every card to fill the viewport. Keep a real
// layout off the flex axis, but hide painting, focus, hit testing and speech.
export const parkedGallery: ViewStyle = {
  ...StyleSheet.absoluteFill,
  ...(Platform.OS === "web" ? ({ visibility: "hidden" } as ViewStyle) : { opacity: 0 }),
};
export const parkedProps = {
  pointerEvents: "none", accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants", "aria-hidden": true,
} as const;
