import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, ScrollView, View, type ScrollViewProps } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { snapRail } from "@naturecare/ui";
import { revealScroll, type RailFrame } from "./railReveal";

/** Keep the first choice visible at the right on both Android and web. With `fade` (the colour behind the rail), an
 * edge that has more choices beyond it fades out, so a clipped chip reads as "scroll for more". */
export function RtlRail({ fade, ...props }: ScrollViewProps & { fade?: string; reveal?: Reveal }) {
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

/** The chosen child's frame (railReveal.ts): the rail scrolls it clear of the edge fades. */
type Reveal = RailFrame | undefined;
const INSET = 40;

function Rail({ children, contentContainerStyle, style, onContentSizeChange, onLayout, onScroll, onEdges, reveal, ...props }: ScrollViewProps & { onEdges?: (start: boolean, end: boolean) => void; reveal?: Reveal }) {
  const rail = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const started = useRef(false);
  const viewport = useRef(0);
  const content = useRef(0);
  const atStart = useRef(true);
  const offset = useRef(0);
  const frame = useRef<ReturnType<typeof requestAnimationFrame> | undefined>(undefined);
  // The latest reveal, and whether it still has to be shown (it may arrive before the rail is measured or aligned).
  const wanted = useRef<Reveal>(reveal);
  useEffect(() => { wanted.current = reveal; });
  const pending = useRef(false);
  const revealed = useRef(false);
  const showReveal = useCallback((animated: boolean) => {
    const target = wanted.current;
    if (!target || !viewport.current || !content.current) return;
    pending.current = false;
    const next = revealScroll(target, { offset: offset.current, viewport: viewport.current, content: content.current }, INSET);
    if (next === null) return;
    // Once the rail has been moved to show a choice it is no longer at its start, so a later content change (a font
    // settling) does not snap it back over the choice.
    atStart.current = false;
    started.current = true;
    offset.current = next;
    rail.current?.scrollTo({ x: next, animated });
  }, []);
  const alignStart = useCallback(() => {
    if (!viewport.current || !content.current || (started.current && !atStart.current)) return;
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    // The browser measures in a ResizeObserver callback, before the frame is painted: aligning now means the rail never
    // paints its far end first and snaps to «الكل» a frame later (QA, 8 December 2026). The frame below confirms it.
    if (Platform.OS === "web" && !started.current) {
      rail.current?.scrollToEnd({ animated: false });
      offset.current = Math.max(0, content.current - viewport.current);
    }
    // Content can be measured before the native viewport exists. Wait for both,
    // then align on the next frame; the first RTL choice remains fully visible.
    frame.current = requestAnimationFrame(() => {
      rail.current?.scrollToEnd({ animated: false });
      offset.current = Math.max(0, content.current - viewport.current);
      started.current = true;
      frame.current = undefined;
      // A choice asked for while aligning is shown after the alignment, never overridden by it.
      if (pending.current) { showReveal(revealed.current); revealed.current = true; }
    });
  }, [showReveal]);
  useEffect(() => () => {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
  }, []);
  // Keep the chosen child fully visible and clear of the fades (one partly visible neighbour stays on each side). The
  // first reveal jumps into place; later ones glide. Until the rail is measured and aligned it waits (pending).
  const revealKey = reveal ? `${"x" in reveal ? "x" + reveal.x : "e" + reveal.end}:${reveal.width}` : "";
  useEffect(() => {
    if (!revealKey) return;
    pending.current = true;
    if (!started.current || frame.current !== undefined) return;
    showReveal(revealed.current);
    revealed.current = true;
  }, [revealKey, showReveal]);
  const afterMeasure = () => {
    alignStart();
    if (pending.current && started.current && frame.current === undefined) { showReveal(revealed.current); revealed.current = true; }
  };
  // A rail that snaps on the phones (snapToInterval) snaps on the web too, with CSS scroll snap: its cards carry
  // snapItem("end"), the edge the first card sits at in this left-to-right, reversed rail.
  return <ScrollView {...props} ref={rail} horizontal showsHorizontalScrollIndicator={false}
    style={[style, { direction: "ltr" }, props.snapToInterval ? snapRail() : null]} contentContainerStyle={[contentContainerStyle, { flexDirection: "row-reverse" }]}
    scrollEventThrottle={props.scrollEventThrottle ?? 16}
    onLayout={(event) => {
      viewport.current = event.nativeEvent.layout.width;
      onEdges?.(false, content.current > viewport.current + 2);
      afterMeasure();
      onLayout?.(event);
    }}
    onScroll={(event) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      offset.current = contentOffset.x;
      atStart.current = contentOffset.x >= Math.max(0, contentSize.width - layoutMeasurement.width) - 2;
      onEdges?.(!atStart.current, contentOffset.x > 2);
      onScroll?.(event);
    }}
    onContentSizeChange={(width, height) => {
      content.current = width;
      onEdges?.(false, width > viewport.current + 2 && viewport.current > 0);
      afterMeasure();
      onContentSizeChange?.(width, height);
    }}>{children}</ScrollView>;
}
