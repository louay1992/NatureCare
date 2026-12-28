import Constants from "expo-constants";
import { Platform } from "react-native";
import { createAppTiming } from "@naturecare/ui/src/app-timing";

// Only account.ts binds a client. A public visit to the store sends nothing.
export const appTiming = createAppTiming("customer", Platform.OS, Constants.expoConfig?.version);
