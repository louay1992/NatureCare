import { cancelAnimation, withTiming, type SharedValue, type WithTimingConfig } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { LANDING_GRACE, landFade } from "./readableFade";

/**
 * landRun for a shared value: times `value` to `to` on the UI thread, and lands on the JavaScript thread when that ends or,
 * when its end is never told, once its time and the grace are over: the value is put at `to`, then `land` runs. Lands
 * once. An animation something else took over (a new value, a grab) also lands at that deadline, so whoever takes over
 * for good calls the returned clean-up first: it stops the animation and lands nothing.
 */
export function landTiming(value: SharedValue<number>, to: number, config: WithTimingConfig & { duration: number }, land: () => void) {
  return landFade((ended) => {
    value.set(withTiming(to, config, (finished) => {
      "worklet";
      if (finished) scheduleOnRN(ended);
    }));
    return () => cancelAnimation(value);
  }, () => { value.set(to); land(); }, config.duration + LANDING_GRACE);
}
