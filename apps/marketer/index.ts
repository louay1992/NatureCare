import "./src/diagnostics";
import { registerRootComponent } from "expo";
import { installWebKeyboard } from "@naturecare/ui";
import App from "./src/live/App";
// The browser's on-screen keyboard reaches React Native's Keyboard (a no-op on the phones): see webKeyboard.ts.
installWebKeyboard();
registerRootComponent(App);
