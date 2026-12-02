// The kit has no haptics library of its own: a component that wants a haptic calls back with one of these kinds, and
// each app plays it through its own feedback layer (which also honours the user's haptics preference).
export type HapticKind = "selection" | "light" | "soft" | "medium" | "heavy" | "success" | "warning" | "error";
export type HapticHandler = (kind: HapticKind) => void;
