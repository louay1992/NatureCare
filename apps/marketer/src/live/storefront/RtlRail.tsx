import React, { useRef } from "react";
import { ScrollView, type ScrollViewProps } from "react-native";

/** Keep the first choice visible at the right on both Android and web. */
export function RtlRail({ children, contentContainerStyle, style, onContentSizeChange, ...props }: ScrollViewProps) {
  const rail = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const started = useRef(false);
  return <ScrollView {...props} ref={rail} horizontal showsHorizontalScrollIndicator={false}
    style={[style, { direction: "ltr" }]} contentContainerStyle={[contentContainerStyle, { flexDirection: "row-reverse" }]}
    onContentSizeChange={(width, height) => {
      if (!started.current && width > 0) {
        rail.current?.scrollToEnd({ animated: false });
        started.current = true;
      }
      onContentSizeChange?.(width, height);
    }}>{children}</ScrollView>;
}
