import { AccessibilityInfo, findNodeHandle, Platform } from "react-native";

/** Hands the focus to a control: TalkBack and VoiceOver land on it on a phone; in a browser it takes the keyboard focus
 *  without scrolling the page. */
export function moveFocus(node: unknown) {
  if (!node) return;
  if (Platform.OS === "web") {
    (node as { focus?: (options?: { preventScroll?: boolean }) => void }).focus?.({ preventScroll: true });
    return;
  }
  const handle = findNodeHandle(node as Parameters<typeof findNodeHandle>[0]);
  if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
}
