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
