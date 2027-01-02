// Whether a part says the same as before, and the ways it calls back (calm.tsx). Pure.

type Bag = Record<string, unknown>;
const isPlain = (value: unknown): value is Bag => {
  if (typeof value !== "object" || value === null) return false;
  const kind = Object.getPrototypeOf(value) as unknown;
  return kind === Object.prototype || kind === null;
};
/** An element of React: what it is, and what it says. */
const isElement = (value: Bag) => "$$typeof" in value;

/** Equal to the eye: the words, the numbers and the shape are the same. A way to call back is always alike, since it is read anew when it is called. */
export function calmAlike(a: unknown, b: unknown): boolean {
  if (Object.is(a, b) || (typeof a === "function" && typeof b === "function")) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((value, n) => calmAlike(value, b[n]));
  if (!isPlain(a) || !isPlain(b)) return false;
  if (isElement(a) || isElement(b)) return a.type === b.type && a.key === b.key && calmAlike(a.props, b.props);
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && calmAlike(a[key], b[key]));
}

/** The same things with every way to call back read from `latest` when it is called. `element` makes one of React's again with other props. */
export function calmed<T>(value: T, latest: () => unknown, element: (from: unknown, props: Bag) => unknown): T {
  const turn = (now: unknown, read: () => unknown): unknown => {
    if (typeof now === "function") return (...given: unknown[]) => (read() as ((...args: unknown[]) => unknown) | undefined)?.(...given);
    if (Array.isArray(now)) return now.map((one, n) => turn(one, () => (read() as unknown[] | undefined)?.[n]));
    if (!isPlain(now)) return now;
    const within = (from: Bag, get: () => unknown) => Object.fromEntries(Object.entries(from).map(([key, one]) => [key, turn(one, () => (get() as Bag | undefined)?.[key])]));
    return isElement(now) ? element(now, within(now.props as Bag, () => (read() as Bag | undefined)?.props)) : within(now, read);
  };
  return turn(value, latest) as T;
}
