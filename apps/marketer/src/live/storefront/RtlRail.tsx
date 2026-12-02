import React, { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, View, type ScrollViewProps } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

/** Keep the first choice visible at the right on both Android and web. With `fade` (the colour behind the rail), an
 * edge that has more choices beyond it fades out, so a clipped chip reads as "scroll for more". */
export function RtlRail({ fade, ...props }: ScrollViewProps & { fade?: string }) {
  const [edges, setEdges] = useState({ start: false, end: false });
  if (!fade) return <Rail {...props} />;
  const clear = fade.length === 7 ? fade + "00" : "transparent";
  return (
    <View style={{ position: "relative" }}>
      <Rail {...props} onEdges={(start, end) => setEdges((e) => (e.start === start && e.end === end ? e : { start, end }))} />
      {edges.end && <LinearGradient pointerEvents="none" colors={[fade, clear]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
        style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 32 }} />}
      {edges.start && <LinearGradient pointerEvents="none" colors={[clear, fade]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
        style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 32 }} />}
    </View>
  );
}

function Rail({ children, contentContainerStyle, style, onContentSizeChange, onLayout, onScroll, onEdges, ...props }: ScrollViewProps & { onEdges?: (start: boolean, end: boolean) => void }) {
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
      onEdges?.(false, content.current > viewport.current + 2);
      alignStart();
      onLayout?.(event);
    }}
    onScroll={(event) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      atStart.current = contentOffset.x >= Math.max(0, contentSize.width - layoutMeasurement.width) - 2;
      onEdges?.(!atStart.current, contentOffset.x > 2);
      onScroll?.(event);
    }}
    onContentSizeChange={(width, height) => {
      content.current = width;
      onEdges?.(false, width > viewport.current + 2 && viewport.current > 0);
      alignStart();
      onContentSizeChange?.(width, height);
    }}>{children}</ScrollView>;
}
