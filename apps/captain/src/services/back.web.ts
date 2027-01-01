// The browser's Back (its button, Android's back gesture in a tab or in the installed app, the iPhone's swipe from the edge) does in the web app
// what the phone's Back does in the app: it closes what stands on top, then goes one page back, and leaves the site only from the first page.
// The screens say it once, with React Native's BackHandler and a window's onRequestClose; here both are given to the browser.
import { BackHandler } from "react-native";
import { installBackHandlerBridge, webBack } from "@naturecare/ui/src/webBack";
import { addressOf } from "../domain/address";

/** A system window answers Escape (react-native-web): the topmost one is asked to close, as the phone asks it. */
const askWindow = () => {
  const windows = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
  if (!windows.length) return false;
  document.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape" }));
  return true;
};
if (typeof document !== "undefined") {
  // The router only ever replaces the address (CaptainApp's setScreen). Left to hear Back itself, it would open the page whose address the entry still has.
  webBack()?.keepAlone();
  installBackHandlerBridge(BackHandler);
  const add = BackHandler.addEventListener;
  BackHandler.addEventListener = (event, listener) => add(event, (press) => askWindow() || listener(press));
}
/** The address of the page he is on, on whichever entry the browser is at: a reload opens that page. */
export const standsAt = (path: string) => webBack()?.setUrl(addressOf(path, process.env.EXPO_BASE_URL));
/** The browser moved the page under the finger itself (the iPhone's swipe): the app does not show the same way a second time. */
export const alreadyShown = () => !!webBack()?.lastBack()?.visual;
