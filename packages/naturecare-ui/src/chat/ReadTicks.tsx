// The state of one's own chat message: a clock while it is sent («يُرسل…»), one tick once the server has it («أُرسلت»),
// two once the peer has read it («قُرئت»). A change crossfades over duration.feedback on the kit's out curve; reduced
// motion swaps at once. The words stay beside the ticks, so the state never rests on an icon or a colour alone.
import React, { useEffect, useRef, useState } from "react";
import { Animated } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { landRun } from "../readableFade";
import { duration, ease, native } from "../motion";
import { T, rtlRow } from "../internal";
import { useReduceMotion, useUITheme } from "../theme";

export type TickState = "sending" | "sent" | "read";
const said: Record<TickState, string> = { sending: "يُرسل…", sent: "أُرسلت", read: "قُرئت" };

export function ReadTicks({ state, color, label, words = said, testID }: { state: TickState; color?: string; label?: string; words?: Record<TickState, string>; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const ink = color ?? theme.inkSoft;
  const [show] = useState(() => new Animated.Value(1));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    if (reduced) { show.setValue(1); return undefined; }
    show.setValue(0);
    const fade = Animated.timing(show, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native });
    return landRun(fade, () => show.setValue(1), duration.feedback);
  }, [state, reduced, show]);
  return (
    <Animated.View style={[rtlRow, { gap: 4, opacity: show }]} testID={testID}>
      <Svg width={16} height={16} viewBox="0 0 24 24" aria-hidden>
        {state === "sending" ? <>
          <Circle cx={12} cy={12} r={8} stroke={ink} strokeWidth={2} fill="none" />
          <Path d="M12 8 V12 L15 14" stroke={ink} strokeWidth={2} strokeLinecap="round" fill="none" />
        </> : <>
          <Path d={state === "read" ? "M2 13 L7 18 L17 7" : "M5 13 L10 18 L20 7"} stroke={ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          {state === "read" && <Path d="M11 17 L12 18 L22 7" stroke={ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
        </>}
      </Svg>
      <T size={12} color={ink} accessibilityLabel={label}>{words[state]}</T>
    </Animated.View>
  );
}
