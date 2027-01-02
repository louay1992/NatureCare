import type { JasmineDock } from "./jasmineDock";
import type { RowFlow } from "./rowFlow";
export function watch(
  get: (name: string) => unknown,
  set: (value: JasmineDock) => void,
): { measure: () => void; stop: () => void };
export function follow(layer: HTMLElement | null, node: HTMLElement | null, flow?: RowFlow): undefined | (() => void);
