// Where «حفظ الصورة» puts the sales card. The app blocks READ/WRITE_EXTERNAL_STORAGE and asks for no
// READ_MEDIA_* permission (app.json), so the photos are used only where saving needs neither:
// iOS (add-only access) and Android 11+ (MediaStore). Older Android keeps the folder picker.
export type CardSaveRoute = "gallery" | "folder" | "download";

export function cardSaveRoute(os: string, version: string | number): CardSaveRoute {
  if (os === "web") return "download";
  if (os === "ios") return "gallery";
  const level = Number(version);
  return os === "android" && Number.isFinite(level) && level >= 30 ? "gallery" : "folder";
}

export function cardSaveDenied(canAskAgain: boolean): { message: string; settings: boolean } {
  return canAskAgain
    ? { message: "لم تُحفظ البطاقة. اسمحي بحفظ الصورة في صورك ثم أعيدي المحاولة.", settings: false }
    : { message: "حفظ الصور مرفوض لهذا التطبيق. اسمحي به من الإعدادات ثم أعيدي المحاولة.", settings: true };
}
