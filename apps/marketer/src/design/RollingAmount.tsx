import React, { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";
import { Txt } from "./kit";
import { formatMoney } from "./format";
import type { TypeRole } from "./tokens";

export function RollingAmount({ value, hidden = false, kind = "display", tone = "brand" }: {
  value: number; hidden?: boolean; kind?: TypeRole; tone?: "brand" | "onHero";
}) {
  const reduce = useReducedMotion();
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
  return <Txt kind={kind} tone={tone} accessibilityLabel={hidden ? "المبلغ مخفي" : formatMoney(value)}
    accessibilityLiveRegion="polite">{hidden ? "••••" : formatMoney(display)}</Txt>;
}
