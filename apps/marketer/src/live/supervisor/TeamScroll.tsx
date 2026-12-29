// Variable-height earnings, rewards and points already have a single scroller.
// Observe that scroller, not every row. The page cursor remains owned by the read
// that produced the visible rows. Original keeps its explicit paging controls.
import React, { createContext, forwardRef, useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, type ScrollViewProps } from "react-native";
import { useJasmine, usePalette } from "../../design/Theme";
import { nearPageEnd } from "./pageEnd";

const NearEnd = createContext(false);
export const TeamScroll = forwardRef<React.ComponentRef<typeof ScrollView>, ScrollViewProps>(function TeamScroll(props, ref) {
  const jasmine = useJasmine();
  const [near, setNear] = useState(false);
  const frame = useRef({ viewport: 0, content: 0, offset: 0 });
  const update = (values: Partial<typeof frame.current>) => {
    Object.assign(frame.current, values);
    setNear(nearPageEnd(frame.current));
  };
  if (!jasmine) return <ScrollView {...props} ref={ref} />;
  return <NearEnd.Provider value={near}>
    <ScrollView {...props} ref={ref} scrollEventThrottle={64}
      onLayout={e => { update({ viewport: e.nativeEvent.layout.height }); props.onLayout?.(e); }}
      onContentSizeChange={(w, h) => { update({ content: h }); props.onContentSizeChange?.(w, h); }}
      onScroll={e => { update({ offset: e.nativeEvent.contentOffset.y }); props.onScroll?.(e); }} />
  </NearEnd.Provider>;
});

export function TeamPageEnd({ cursor, busy, load, enabled = true }: {
  cursor: string; busy: boolean; load: () => Promise<void>; enabled?: boolean;
}) {
  const near = useContext(NearEnd);
  const c = usePalette();
  const requested = useRef<string | null>(null);
  useEffect(() => {
    if (!near || !enabled || busy || requested.current === cursor) return;
    // Appending a page increases the content height. Wait for its layout before
    // deciding whether the viewport still needs another page on a tall screen.
    const timer = setTimeout(() => {
      requested.current = cursor;
      void load();
    }, 90);
    return () => clearTimeout(timer);
  }, [near, cursor, busy, enabled, load]);
  return busy ? <ActivityIndicator color={c.brand} accessibilityRole="progressbar" accessibilityLabel="جارٍ تحميل السجلات" /> : null;
}
