// Whether what a line shows is still the same. A page draws its lines anew at every touch; one that would show the same stays as it is, so a
// motion on that page has the whole frame to itself. Pure.

/** Two values that say the same: plain objects and lists are read through, down to `deep` levels; anything else has to be the very same. */
export function alike(a: unknown, b: unknown, deep = 3): boolean {
  if (Object.is(a, b)) return true;
  if (!deep || !plain(a) || !plain(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const was = a as Record<string, unknown>, now = b as Record<string, unknown>, keys = Object.keys(was);
  return keys.length === Object.keys(now).length && keys.every((key) => key in now && alike(was[key], now[key], deep - 1));
}
const plain = (value: unknown) => typeof value === "object" && value !== null && !("$$typeof" in value) && (Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
