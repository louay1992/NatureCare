import React, { useRef } from "react";
import { Pressable } from "react-native-gesture-handler";

type Props = React.ComponentProps<typeof Pressable>;
type Press = Parameters<NonNullable<Props["onPress"]>>[0];

/** RNGH recognizes the press alongside pointer gestures. Commit a finger press
 * on touchend, before allowing its control to disappear, and cancel the browser's
 * compatibility click so it cannot press the screen underneath a closing sheet. */
export function ActionPressable({ onPress, ...props }: Props) {
  // null: idle, false: finger down, event: recognized press awaiting touchend.
  const pending = useRef<Press | false | null>(null);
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
