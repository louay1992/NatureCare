import { createContext, type ComponentRef, type RefObject } from "react";
import type { View } from "react-native";

// A modal owns its keyboard viewport; fields ask it to reveal what is being typed in. `field`: the whole field (its label,
// its box and the error line under it), kept in view above whatever sits at the foot (a sheet's footer, then the
// keyboard); without it, the focused input.
export type FieldRef = RefObject<ComponentRef<typeof View> | null>;
export type RevealField = (field?: FieldRef) => void;
export const KeyboardFocus = createContext<RevealField>(() => {});
