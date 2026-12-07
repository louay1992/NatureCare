// KeyboardAvoidingView that also works in the browser. On the phones it is React Native's own (with the same
// `behavior`; without one, a plain View, as the screens had it). On the web, where react-native-web's version is a plain
// View, it adds room at its foot for the part of it the on-screen keyboard covers (iPhone; Android's layout already
// shrinks), so its footer and buttons sit on the keyboard instead of under it. With `reveal`, it also keeps the focused
// field, and the form's action when both fit, in view above the keyboard (webKeyboard.ts, revealFocusedField).
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, View, type KeyboardAvoidingViewProps, type ViewProps } from "react-native";
import { useReduceMotion } from "./theme";
import { revealFocusedField, useHoldKeyboardRoom, useWebKeyboard } from "./webKeyboard";

export type KeyboardRoomProps = ViewProps & {
  /** The phones' KeyboardAvoidingView behaviour; none: a plain View there. */
  behavior?: KeyboardAvoidingViewProps["behavior"];
  keyboardVerticalOffset?: number;
  /** Web: keep the focused field (and its form's action) in view when the keyboard opens or the focus moves. */
  reveal?: boolean;
};

export function KeyboardRoom(props: KeyboardRoomProps) {
  if (Platform.OS === "web") return <WebKeyboardRoom {...props} />;
  const { behavior, keyboardVerticalOffset, reveal: _reveal, children, ...rest } = props;
  if (!behavior) return <View {...rest}>{children}</View>;
  return <KeyboardAvoidingView behavior={behavior} keyboardVerticalOffset={keyboardVerticalOffset} {...rest}>{children}</KeyboardAvoidingView>;
}

function WebKeyboardRoom({ behavior: _behavior, keyboardVerticalOffset: _offset, reveal = false, style, children, ...rest }: KeyboardRoomProps) {
  const node = useRef<React.ComponentRef<typeof View>>(null);
  const keyboard = useWebKeyboard();
  const still = useReduceMotion();
  const [room, setRoom] = useState(0);
  // The part of this frame under the keyboard's top (its padding is inside it, so adding room never moves its foot).
  const measure = useCallback(() => {
    const element = node.current as unknown as HTMLElement | null;
    if (!element?.getBoundingClientRect || !keyboard.open || !keyboard.inset) { setRoom(0); return; }
    const bottom = element.getBoundingClientRect().bottom;
    setRoom(Math.max(0, Math.round(bottom - keyboard.top)));
  }, [keyboard.open, keyboard.inset, keyboard.top]);
  useLayoutEffect(measure, [measure]);
  // While the keyboard is up this frame makes room for it and its fields are kept in view here (reveal) or by the frame
  // inside (a sheet, the ads wizard): Safari's pan only hides the frame's top, so it goes (and the room follows).
  useHoldKeyboardRoom(node, keyboard.open);
  // After the room is laid out (the next frame), the focused field and its action come into view above the keyboard.
  const show = useCallback(() => {
    if (!reveal) return;
    requestAnimationFrame(() => revealFocusedField(node.current as unknown as Element, { smooth: !still }));
  }, [reveal, still]);
  useEffect(() => { if (keyboard.open) show(); }, [keyboard.open, keyboard.top, room, show]);
  useEffect(() => {
    const element = node.current as unknown as HTMLElement | null;
    if (!reveal || !element?.addEventListener || !keyboard.open) return;
    const moved = () => setTimeout(show, 60);
    element.addEventListener("focusin", moved);
    return () => element.removeEventListener("focusin", moved);
  }, [reveal, keyboard.open, show]);
  return <View ref={node} {...rest} style={[style, room > 0 && { paddingBottom: room }]} onLayout={(event) => { measure(); rest.onLayout?.(event); }}>
    {children}
  </View>;
}
