import React, { useEffect, useState } from "react";
import { AppState, Platform, View } from "react-native";
import Animated, { FadeOut, ReduceMotion } from "react-native-reanimated";
import { Landing } from "@naturecare/ui";
import { Banner } from "../../design/kit";
import { space } from "../../design/tokens";
import { SteadyWhilePressed, usePressHeld } from "../SteadyWhilePressed";
import { PRICE_CHECK_AFTER, priceCheckMessage } from "./priceCheck";

/** The prices on screen are not confirmed yet: a store-wide offer is being prepared on the server, or a check got no
 *  answer (App `unconfirmedAt`: when the server last confirmed them). She keeps browsing, and the line leaves by itself
 *  with the answer that confirms them. It waits a moment first, so a check that ends at once says nothing; and on the
 *  web, if she is pressing when that moment comes, until her press is delivered: it stands above the page and moves it. */
export function PriceCheckNotice({ since }: { since: number }) {
  const [now, setNow] = useState<number>();
  useEffect(() => {
    const update = () => { if (AppState.currentState === "active") setNow(Date.now()); };
    const first = setTimeout(update, PRICE_CHECK_AFTER);
    const timer = setInterval(update, 30_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, []);
  const pressHeld = usePressHeld();
  return <SteadyWhilePressed held={pressHeld}>{now === undefined ? null : <PriceLine since={since} now={now} />}</SteadyWhilePressed>;
}

function PriceLine({ since, now }: { since: number; now: number }) {
  // The web exit belongs to the outer row. Reparenting an exiting child when
  // its wrapper disappears can otherwise leave two animation-end removals.
  if (Platform.OS === "web") {
    return <Animated.View testID="price-check-notice" style={{ paddingHorizontal: space.md }}
      exiting={FadeOut.duration(120).reduceMotion(ReduceMotion.System)}>
      <Landing><Banner tone="info" animate={false} message={priceCheckMessage(since, now)} /></Landing>
    </Animated.View>;
  }
  return <View testID="price-check-notice" style={{ paddingHorizontal: space.md }}>
    <Banner tone="info" message={priceCheckMessage(since, now)} />
  </View>;
}
