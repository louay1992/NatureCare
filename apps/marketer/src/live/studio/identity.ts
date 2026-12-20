import * as Picker from "expo-image-picker";
import { Platform } from "react-native";

// Transient only. A file URL never enters the draft, storage, caption or quote.
export async function pickLogo() {
  const result = await Picker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: false, allowsMultipleSelection: false });
  if (result.canceled) return;
  const image = result.assets[0];
  if (
    !image ||
    !/^image\/(png|jpeg|webp)$/i.test(image.mimeType || image.file?.type || "") ||
    (image.fileSize ?? image.file?.size ?? Infinity) > 3 * 1024 * 1024 ||
    image.width <= 0 ||
    image.height <= 0 ||
    image.width * image.height > 4000000
  )
    throw Error("اختاري شعار PNG أو JPG أو WebP حتى ٣ ميغابايت و٤ ملايين بكسل.");
  if (Platform.OS === "web" && image.file) return URL.createObjectURL(image.file);
  if (Platform.OS !== "web" && /^(file|content):\/\//.test(image.uri)) return image.uri;
  throw Error("تعذّرت قراءة الشعار. اختاري صورة أخرى.");
}

export function releaseLogo(uri?: string) {
  if (Platform.OS === "web" && uri?.startsWith("blob:")) URL.revokeObjectURL(uri);
}
