// The cart's flight and its pulse live outside the app's root component (performance review, 6 December 2026). Before,
// starting a flight, its landing and the pulse were each a state change of Shell, so each re-rendered about 2,500
// components (most of them on hidden tabs) at the very moment the motion had to start. Now each one re-renders only
// what draws it: the flight layer, the brand bar's cart, and the Plus mark that steps aside while a flight is on.
import { useSyncExternalStore } from "react";
import type { CartFlight } from "./CartFly";

export type Flying = CartFlight & { id: number };

const listeners = new Set<() => void>();
let current: Flying | undefined;
let flights = 0;
let beats = 0;
const notify = () => { for (const listener of [...listeners]) listener(); };
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const cartFlight = {
  /** A new flight (a second add from the same card is a new one too, so its drawing starts over). */
  start(flight: CartFlight) { flights += 1; current = { ...flight, id: flights }; notify(); },
  end() { if (!current) return; current = undefined; notify(); },
  current: () => current,
  flying: () => current !== undefined,
  subscribe,
};

export const cartBeat = {
  /** One pulse of the cart (a landing, or the pulse alone when the card is off screen). */
  pulse() { beats += 1; notify(); },
  count: () => beats,
  subscribe,
};

export const useCartFlight = () => useSyncExternalStore(subscribe, cartFlight.current, cartFlight.current);
export const useCartFlying = () => useSyncExternalStore(subscribe, cartFlight.flying, cartFlight.flying);
export const useCartBeat = () => useSyncExternalStore(subscribe, cartBeat.count, cartBeat.count);
