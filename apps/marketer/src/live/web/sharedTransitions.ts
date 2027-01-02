// The browser compositor has no authority over the native navigation stack.
export type { TransitionHost } from "./sharedRuntime.web";
import type { TransitionHost } from "./sharedRuntime.web";
export function mountTransitions(): TransitionHost | null { return null; }
