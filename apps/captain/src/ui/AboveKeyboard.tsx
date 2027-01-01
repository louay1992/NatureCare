// The room of a window that begins at the top of the screen, while the keyboard is open: it ends where the keyboard begins.
//
// On Android React Native's KeyboardAvoidingView ("height") reckons that room from the height it last had itself. Told twice before its new height
// has reached it, as a slow phone does, it takes the keyboard off twice: for a moment the list of the window has no height at all, Android takes
// the focus from a field that has none, and what he goes on writing is lost (35 became 3). Here the keyboard's own edge is the whole answer, so it
// may be told as often and as late as the phone likes.
import { useEffect, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, View, type ViewProps } from "react-native";

export function AboveKeyboard(props: ViewProps) {
  return Platform.OS === "android" ? <Edge {...props} /> : <KeyboardAvoidingView behavior="padding" {...props} />;
}

function Edge({ style, ...props }: ViewProps) {
  const [edge, setEdge] = useState<number | null>(null);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", (event) => setEdge(event.endCoordinates.screenY)), gone = Keyboard.addListener("keyboardDidHide", () => setEdge(null));
    return () => { shown.remove(); gone.remove(); };
  }, []);
  return <View {...props} style={[style, edge !== null && { maxHeight: edge }]} />;
}
