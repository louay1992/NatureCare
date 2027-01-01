// The motions of the app in the browser (domain/steady.ts says why): a frame that came late does not make them jump. Loaded once, before the app.
import { Animated } from "react-native";
import { unseen } from "../domain/steady";

/** What react-native-web keeps of a motion that runs. */
type Motion = { onUpdate: () => void; _startTime?: number; _lastTime?: number; nc?: { of: number; seen: number; given: number } };

function steady(begin: (value: Animated.Value) => Animated.CompositeAnimation, clock: "_startTime" | "_lastTime") {
  const value = new Animated.Value(0), run = begin(value);
  run.start();
  const motion = (value as unknown as { _animation?: Motion | null })._animation, kind = motion && (Object.getPrototypeOf(motion) as Motion), frame = kind?.onUpdate;
  run.stop();
  // Another version of react-native-web that keeps its time differently simply moves as it did.
  if (!kind || typeof frame !== "function" || typeof motion?.[clock] !== "number") return;
  kind.onUpdate = function (this: Motion) {
    const now = Date.now(), began = this[clock]!, mine = this.nc ??= { of: began, seen: began, given: 0 }, lost = unseen(mine.seen, now, mine.given);
    mine.given += lost;
    this[clock] = this[clock]! + lost;
    mine.seen = now;
    frame.call(this);
  };
}
/** One motion of each kind, started and stopped in the same moment, only to be known. */
function known() {
  steady((value) => Animated.timing(value, { toValue: 1, duration: 1000, useNativeDriver: false }), "_startTime");
  steady((value) => Animated.spring(value, { toValue: 1, useNativeDriver: false }), "_lastTime");
}
known();
