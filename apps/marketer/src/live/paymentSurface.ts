import { requireOptionalNativeModule } from "expo";
import { Clipboard, Platform } from "react-native";
import { qrMatrix } from "./share/qr";

// Installed binaries predating expo-clipboard can still paste an explicitly selected code.
// A legacy fire-and-forget write cannot fulfil the copy requirement. Use manual confirmation there.
type NativeClipboard = {
  setStringAsync(text: string, options: object): Promise<boolean>;
  getStringAsync(options: object): Promise<string>;
};
const clipboard = Platform.OS === "web" ? null : requireOptionalNativeModule<NativeClipboard>("ExpoClipboard");
export const paymentTools = {
  matrix: qrMatrix,
  async copy(text: string) {
    if (Platform.OS === "web") return navigator.clipboard.writeText(text);
    if (!await clipboard?.setStringAsync(text, {})) throw Error("copy unavailable");
  },
  async paste() {
    if (Platform.OS === "web") return navigator.clipboard.readText();
    return clipboard ? clipboard.getStringAsync({}) : Clipboard.getString();
  },
};
