// Text to a chat from any screen: the phone's share sheet on Android and iOS (unchanged), and on the web the browser's
// share sheet, or the clipboard where there is none (desktop Firefox, in-app browsers). A dismissed sheet is a cancel,
// never an error. Call it straight from the tap (no await before it), so iOS Safari still lets the share sheet open.
import { Platform, Share } from "react-native";
import { shareTextOnWeb, textShareNotice, type TextShareResult } from "./webShare";

export { textShareNotice, type TextShareResult };

export function shareText(message: string, title?: string): Promise<TextShareResult> {
  if (Platform.OS === "web") {
    if (typeof navigator === "undefined") return Promise.resolve("unavailable");
    return shareTextOnWeb(navigator, { text: message, title });
  }
  return Share.share(title ? { message, title } : { message })
    .then((result) => result.action === Share.dismissedAction ? "cancelled" as const : "shared" as const,
      (error) => /cancel|dismiss/i.test((error as Error)?.message ?? "") ? "cancelled" as const : "failed" as const);
}
