// An order that is handed over: the green leaf it was written on comes off the page, turns and shrinks on its way, and lands in the flower of the
// day as one of its own petals. Pure: where the petal lies and how the leaf gets there, as tables both animation systems can follow.
import type { Box } from "./travel";

const STEPS = 18, clamp = (v: number) => Math.max(0, Math.min(1, v));
/** How far `v` has come between two moments. */
const part = (v: number, from: number, to: number) => clamp((v - from) / (to - from));

/** One petal of a flower that stands in `flower`: its middle, the way it points in degrees, and the side of the square leaf that covers it. */
export function petalIn(flower: Box, petal: readonly [number, number, number, number]) {
  const [x, y, w, h] = petal, cx = x + w / 2, cy = y + h / 2, a = Math.atan2(cy - 0.5, cx - 0.5), long = (w * Math.abs(Math.cos(a)) + h * Math.abs(Math.sin(a))) * flower.width;
  return { x: flower.x + cx * flower.width, y: flower.y + cy * flower.height, angle: (a * 180) / Math.PI, side: long / Math.SQRT2 };
}

export type Fall = ReturnType<typeof fallOf>;
/** From the leaf as it lies (`from`) to the petal. Each table says a value for the same moments `at`, 0 where it lies and 1 where it has landed. */
export function fallOf(from: Box, to: ReturnType<typeof petalIn>) {
  const at = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS), sx = to.side / from.width, sy = to.side / from.height, turn = ((((to.angle + 135) % 180) + 180) % 180) - 90;
  const dx = to.x - (from.x + from.width / 2), dy = to.y - (from.y + from.height / 2), swing = (v: number) => Math.sin(v * Math.PI);
  const table = (say: (v: number) => number) => ({ inputRange: at, outputRange: at.map(say) }), turns = (say: (v: number) => number) => ({ inputRange: at, outputRange: at.map((v) => say(v).toFixed(2) + "deg") });
  // At first it lies exactly on what it is a picture of: it comes up in the moment in which that picture is read.
  return {
    leaf: { x: table((v) => dx * v + swing(v) * 26), y: table((v) => dy * v), turn: turns((v) => turn * v + swing(v) * 16), wide: table((v) => sx ** v), high: table((v) => sy ** v), seen: table((v) => part(v, 0, 0.05) * (1 - part(v, 0.52, 0.86))) },
    /** Its square corners round off as it comes loose. */
    square: table((v) => 1 - part(v, 0.02, 0.24)),
    number: table((v) => 1 - part(v, 0.06, 0.36)),
    petal: { x: table((v) => dx * (v - 1) + swing(v) * 26), y: table((v) => dy * (v - 1)), turn: turns((v) => turn * (v - 1) + swing(v) * 16), size: table((v) => Math.sqrt(sx * sy) ** (v - 1)), seen: table((v) => part(v, 0.4, 0.56)) },
  };
}
