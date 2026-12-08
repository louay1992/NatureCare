import React, { useEffect, useRef, useState } from "react";
import { Txt } from "./kit";
import { formatMoney } from "./format";
import { useReducedMotionSetting } from "./motion";
import type { TypeRole } from "./tokens";

// A balance that counts to its new value over 400 ms. Tabular digits keep its width on every frame, so the amount does not
// shimmy sideways. Reduced motion is followed live: turned on mid-roll, the effect re-runs, the frame loop stops and the
// final amount shows at once (this is a JS loop, so Reanimated's ReduceMotion.System cannot stop it).
export function RollingAmount({ value, hidden = false, kind = "display", tone = "brand" }: {
  value: number; hidden?: boolean; kind?: TypeRole; tone?: "brand" | "onHero";
}) {
  const reduce = useReducedMotionSetting();
  const previous = useRef(value);
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    const from = previous.current;
    previous.current = value;
    if (hidden || reduce || !Number.isFinite(from) || !Number.isFinite(value)) {
      setDisplay(value);
      return;
    }
    let frame = 0;
    const start = Date.now();
    const update = () => {
      const elapsed = Math.min(1, (Date.now() - start) / 400);
      setDisplay(Math.round((from + (value - from) * (1 - (1 - elapsed) ** 3)) * 100) / 100);
      if (elapsed < 1) frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [value, hidden, reduce]);
  return <Txt kind={kind} tone={tone} numeric accessibilityLabel={hidden ? "المبلغ مخفي" : formatMoney(value)}
    accessibilityLiveRegion="polite">{hidden ? "••••" : formatMoney(display)}</Txt>;
}
