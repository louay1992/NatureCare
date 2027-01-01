import type { JasmineDock } from "./jasmineDock";
// On the phone The native layer reads the offset forwarded from the existing ScrollView.
export function watch(
  _get: (name: string) => unknown,
  _set: (value: JasmineDock) => void,
): { measure: () => void; stop: () => void } | undefined {
  return undefined;
}
