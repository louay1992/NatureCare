import { registerRootComponent } from "expo";
import { installWebKeyboard } from "@naturecare/ui";
import { Platform } from "react-native";
// The browser's on-screen keyboard reaches React Native's Keyboard (a no-op on the phones): see webKeyboard.ts.
installWebKeyboard();
// Do not initialise a session, diagnostics or RPC client in the isolated review.
const review = Platform.OS === "web" && process.env.EXPO_PUBLIC_TSA_REVIEW === "1" &&
  process.env.EXPO_PUBLIC_MARKETER_PREVIEW === "1" && typeof location !== "undefined" &&
  new URLSearchParams(location.search).get("tsa-review");
if (review === "deposit" || review === "sale") {
  void import("./src/live/TsaReview").then(({ default: Demo }) => registerRootComponent(Demo));
} else {
  require("./src/diagnostics");
  registerRootComponent(require("./src/live/App").default);
}
