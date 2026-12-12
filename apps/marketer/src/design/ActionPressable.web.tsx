import React, { createContext, useContext, useRef } from "react";
import { Pressable as StandardPressable } from "react-native";
import { Pressable } from "react-native-gesture-handler";

export const ActionPressScope = createContext(false);
type Props = React.ComponentProps<typeof Pressable> & React.ComponentProps<typeof StandardPressable>;
type Press = Parameters<NonNullable<React.ComponentProps<typeof Pressable>["onPress"]>>[0];

/** RNGH recognizes the press alongside pointer gestures. Commit a finger press
 * on touchend, before allowing its control to disappear, and cancel the browser's
 * compatibility click so it cannot press the screen underneath a closing sheet. */
export function ActionPressable({ onPress, ...props }: Props) {
  const gesture = useContext(ActionPressScope);
  // null: idle, false: finger down, event: recognized press awaiting touchend.
  const pending = useRef<Press | false | null>(null);
  if (!gesture) return <StandardPressable {...props} onPress={onPress} />;
  return <Pressable {...props}
    onTouchStart={() => { pending.current = false; }}
    onTouchCancel={() => { pending.current = null; }}
    onTouchEnd={(event) => {
      const press = pending.current;
      pending.current = null;
      if (press) { event.preventDefault(); onPress?.(press); }
    }}
    onPress={(event) => {
      if (pending.current !== null) pending.current = event;
      else onPress?.(event);
    }} />;
}
