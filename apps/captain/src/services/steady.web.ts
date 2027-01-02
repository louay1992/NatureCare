// The motions of the app in the browser (domain/steady.ts says why): a frame that came late does not make them jump. Loaded once, before the app.
import { Animated } from "react-native";
import { unseen } from "../domain/steady";
import { aloft } from "./aloft.web";

/** What react-native-web keeps of a motion that runs. */
type Motion = { onUpdate: () => void; _startTime?: number; _lastTime?: number; nc?: { of: number; seen: number; given: number } };

/** The kind of a motion, known from one that is started and stopped in the same moment. Another version of react-native-web that keeps its
 *  time differently simply moves as it did. */
function kindOf(begin: (value: Animated.Value) => Animated.CompositeAnimation, clock: "_startTime" | "_lastTime") {
  const value = new Animated.Value(0), run = begin(value);
  run.start();
  const motion = (value as unknown as { _animation?: Motion | null })._animation, kind = motion && (Object.getPrototypeOf(motion) as Motion);
  run.stop();
  return kind && typeof kind.onUpdate === "function" && typeof motion?.[clock] === "number" ? kind : null;
}
/** Takes off the clock the time in which nothing could be seen. */
const late = (clock: "_startTime" | "_lastTime") => (motion: Motion) => {
  const now = Date.now(), began = motion[clock]!, mine = motion.nc ??= { of: began, seen: began, given: 0 }, lost = unseen(mine.seen, now, mine.given);
  mine.given += lost;
  motion[clock] = motion[clock]! + lost;
  mine.seen = now;
};
/** One motion of each kind, started and stopped in the same moment, only to be known. */
function known() {
  const timing = kindOf((value) => Animated.timing(value, { toValue: 1, duration: 1000, useNativeDriver: false }), "_startTime");
  const spring = kindOf((value) => Animated.spring(value, { toValue: 1, useNativeDriver: false }), "_lastTime");
  if (timing && spring) aloft(timing, spring, { timing: late("_startTime"), spring: late("_lastTime") });
}
known();
