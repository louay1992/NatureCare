import { AccessibilityInfo, Platform } from "react-native";

/** Follows TalkBack and VoiceOver: calls `onChange` with the current answer, then on every change; returns the stop.
 *  The web cannot tell (react-native-web's isScreenReaderEnabled always answers «on»), so there it reports nothing and
 *  the caller keeps «off»: the home carousel and the other timed motion play in the browser as on the phone, and reduced
 *  motion is still honoured through the system setting (useReducedMotion). tests/web-polish.test.ts keeps every other
 *  caller on this helper. */
export function watchScreenReader(onChange: (on: boolean) => void, os: string = Platform.OS): () => void {
  if (os === "web") return () => {};
  let alive = true;
  void AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (alive) onChange(on); }).catch(() => {});
  const subscription = AccessibilityInfo.addEventListener("screenReaderChanged", onChange);
  return () => { alive = false; subscription.remove(); };
}

/** Follows every Android accessibility service, not only TalkBack: Switch Access, Voice Access, and UIAutomator, which
 *  the device acceptance journey reads the screen with. While one is on, motion that runs by itself (the home stage's
 *  turning panels and their filling segment) stands still: a view that changes every frame never lets the window go
 *  quiet, so those services cannot read it, and WCAG 2.2.2 asks that such motion can be stopped. Only Android can tell
 *  (React Native rejects the call elsewhere), so the web and iOS report nothing and the caller keeps «off». */
export function watchAssistiveService(onChange: (on: boolean) => void, os: string = Platform.OS): () => void {
  if (os !== "android") return () => {};
  let alive = true;
  void AccessibilityInfo.isAccessibilityServiceEnabled().then((on) => { if (alive) onChange(on); }).catch(() => {});
  const subscription = AccessibilityInfo.addEventListener("accessibilityServiceChanged", onChange);
  return () => { alive = false; subscription.remove(); };
}
