import assert from "node:assert/strict";
import test from "node:test";
import { cartBeat, cartFlight } from "../src/live/storefront/cartFlight.ts";

const flight = (x: number) => ({ origin: { x, y: 10, size: 64 }, x: 300, y: 40 });

test("a flight starts with an id of its own, tells its listeners, and ends once", () => {
  let heard = 0;
  const stop = cartFlight.subscribe(() => { heard += 1; });
  cartFlight.start(flight(20));
  const first = cartFlight.current();
  assert.equal(first?.origin.x, 20);
  assert.equal(cartFlight.flying(), true);
  // The same card again (a second add) is a new flight, so its drawing starts over.
  cartFlight.start(flight(20));
  assert.notEqual(cartFlight.current()?.id, first?.id);
  cartFlight.end();
  cartFlight.end();
  assert.equal(cartFlight.current(), undefined);
  assert.equal(cartFlight.flying(), false);
  assert.equal(heard, 3, "two starts and one end (ending nothing tells no one)");
  stop();
  cartFlight.start(flight(5));
  assert.equal(heard, 3, "an unsubscribed listener hears nothing");
  cartFlight.end();
});

test("each pulse of the cart counts once and tells its listeners", () => {
  let heard = 0;
  const stop = cartBeat.subscribe(() => { heard += 1; });
  const before = cartBeat.count();
  cartBeat.pulse();
  cartBeat.pulse();
  assert.equal(cartBeat.count(), before + 2);
  assert.equal(heard, 2);
  stop();
});
