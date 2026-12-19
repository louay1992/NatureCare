// The connection lost and regained, as events (connectionState.ts): NetInfo on the phone, the browser's `online` and
// `offline` events on the web. Nothing here asks the network or runs on a timer: NetInfo listens to the system, with its
// own reachability probe turned off (NETINFO_CONFIG), and the web listens to the browser.
import NetInfo from "@react-native-community/netinfo";
import { Platform } from "react-native";
import { createConnectionWatch, NETINFO_CONFIG, readingOnline, type ConnectionChange } from "./connectionState";

let configured = false;

export function watchConnection(handlers: { lost(): void; regained(): void; doubt?(): void }): () => void {
  const feed = createConnectionWatch((change: ConnectionChange) => (change === "lost" ? handlers.lost() : change === "doubt" ? handlers.doubt?.() : handlers.regained()));
  if (Platform.OS === "web") {
    if (typeof window === "undefined") return () => {};
    const online = () => feed(true), offline = () => feed(false);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => { window.removeEventListener("online", online); window.removeEventListener("offline", offline); };
  }
  if (!configured) { NetInfo.configure(NETINFO_CONFIG); configured = true; }
  // The listener also receives the current state once, right away.
  return NetInfo.addEventListener((state) => feed(readingOnline(state, Platform.OS)));
}
