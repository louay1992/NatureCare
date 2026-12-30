import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { serverNow } from "./ChallengeParts";
import { nextBoundary } from "./challengeWindow";
import type { ChallengesPage } from "./challenge";

// One local timer, including the exact second a button must disappear. No polling.
export function useChallengeClock(page?: ChallengesPage | null) {
  const [tick, setTick] = useState(Date.now);
  useEffect(() => {
    const resume = () => setTick(Date.now());
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") resume();
    });
    const now = serverNow();
    const timer = setTimeout(resume, Math.max(1, nextBoundary(page?.challenges ?? [], serverNow(tick)) - now));
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [page, tick]);
  return serverNow(tick);
}
