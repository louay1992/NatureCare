import { createContext } from "react";

// A modal owns its keyboard viewport; fields ask it to reveal the focused input.
export const KeyboardFocus = createContext<() => void>(() => {});
