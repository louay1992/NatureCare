import { createContext } from "react";
export const ActionPressScope = createContext(false);
// The native controls keep React Native's press lifecycle.
export { Pressable as ActionPressable } from "react-native";
