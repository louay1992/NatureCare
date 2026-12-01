import React, { useCallback, useEffect, useRef } from "react";
import { ScrollView, type ScrollViewProps } from "react-native";

/** Keep the first choice visible at the right on both Android and web. */
export function RtlRail({ children, contentContainerStyle, style, onContentSizeChange, onLayout, onScroll, ...props }: ScrollViewProps) {
  const rail = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const started = useRef(false);
  const viewport = useRef(0);
  const content = useRef(0);
  const atStart = useRef(true);
  const frame = useRef<ReturnType<typeof requestAnimationFrame> | undefined>(undefined);
  const alignStart = useCallback(() => {
    if (!viewport.current || !content.current || (started.current && !atStart.current)) return;
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    // Content can be measured before the native viewport exists. Wait for both,
    // then align on the next frame; the first RTL choice remains fully visible.
    frame.current = requestAnimationFrame(() => {
      rail.current?.scrollToEnd({ animated: false });
      started.current = true;
      frame.current = undefined;
    });
  }, []);
  useEffect(() => () => {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
  }, []);
  return <ScrollView {...props} ref={rail} horizontal showsHorizontalScrollIndicator={false}
    style={[style, { direction: "ltr" }]} contentContainerStyle={[contentContainerStyle, { flexDirection: "row-reverse" }]}
    scrollEventThrottle={props.scrollEventThrottle ?? 16}
    onLayout={(event) => {
      viewport.current = event.nativeEvent.layout.width;
      alignStart();
      onLayout?.(event);
    }}
    onScroll={(event) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      atStart.current = contentOffset.x >= Math.max(0, contentSize.width - layoutMeasurement.width) - 2;
      onScroll?.(event);
    }}
    onContentSizeChange={(width, height) => {
      content.current = width;
      alignStart();
      onContentSizeChange?.(width, height);
    }}>{children}</ScrollView>;
}
