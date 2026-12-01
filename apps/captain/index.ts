import "react-native-url-polyfill/auto";
/* eslint-disable @typescript-eslint/no-require-imports -- The two entries must stay mutually exclusive at runtime. */

// The fixture review renders the real feature, but never boots production push, routing or account data.
// Expo replaces this public build flag statically. The review component also checks preview + loopback at runtime.
if (process.env.EXPO_PUBLIC_PEER_REVIEW === "1") {
  const { registerRootComponent } = require("expo") as typeof import("expo");
  const PeerReview = require("./src/review/PeerReview").default as typeof import("./src/review/PeerReview").default;
  registerRootComponent(PeerReview);
} else {
  require("./src/diagnostics");
  require("./src/services/push");
  require("expo-router/entry");
}
