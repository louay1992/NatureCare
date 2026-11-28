import { Platform } from "react-native";
import * as Application from "expo-application";
import * as Intent from "expo-intent-launcher";
import * as LegacyFiles from "expo-file-system/legacy";
import { File } from "expo-file-system";
import { requireNativeModule } from "expo";
import { config } from "./config";
import { releaseFromManifest, type Release } from "../domain/updates";
export async function checkApk() {
  if (Platform.OS !== "android" || config.preview) return null;
  const origins = [config.downloadOrigin, config.appOrigin];
  const feeds = [
    "https://raw.githubusercontent.com/louay1992/NatureCare/android-releases/latest.json",
    ...new Set(origins.map((origin) => origin + "/downloads/latest.json")),
  ];
  for (const feed of feeds) {
    try {
      const response = await fetch(feed, {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) continue;
      const text = await response.text();
      if (text.length > 65536) continue;
      const release = releaseFromManifest(
        JSON.parse(text),
        Number(Application.nativeBuildVersion || 20000),
        Number(Platform.Version),
        origins,
      );
      if (release) return release;
    } catch {
      /* Try the existing alternate feed. */
    }
  }
  return null;
}
export async function installApk(
  release: Release,
  onProgress: (percent: number) => void,
) {
  if (Platform.OS !== "android" || config.preview)
    throw Error("التثبيت متاح في حزمة Android الأصلية");
  const file =
    (LegacyFiles.cacheDirectory || "") +
    "captain-update-" +
    release.versionCode +
    ".apk";
  const task = LegacyFiles.createDownloadResumable(release.url, file, {}, (p) =>
    onProgress(
      p.totalBytesExpectedToWrite > 0
        ? Math.min(
            99,
            Math.round(
              (p.totalBytesWritten / p.totalBytesExpectedToWrite) * 100,
            ),
          )
        : 0,
    ),
  );
  try {
    const result = await task.downloadAsync();
    if (!result || result.status !== 200) throw Error("تعذّر تنزيل التحديث");
    const apk = new File(file);
    if (
      apk.size !== release.size ||
      (await apk.digest("SHA-256")).toLowerCase() !== release.sha256
    )
      throw Error("فشل التحقق من سلامة ملف التحديث");
    await requireNativeModule<{
      verifyApk: (
        uri: string,
        packageName: string,
        code: number,
        name: string,
      ) => Promise<boolean>;
    }>("CaptainInstaller").verifyApk(
      file,
      release.packageName,
      release.versionCode,
      release.versionName,
    );
    onProgress(100);
    const uri = await LegacyFiles.getContentUriAsync(file);
    await Intent.startActivityAsync("android.intent.action.VIEW", {
      data: uri,
      flags: 1,
      type: "application/vnd.android.package-archive",
    });
  } catch (error) {
    await LegacyFiles.deleteAsync(file, { idempotent: true }).catch(() => {});
    throw error;
  }
}
export async function installerSettings() {
  if (Platform.OS === "android")
    await Intent.startActivityAsync(
      "android.settings.MANAGE_UNKNOWN_APP_SOURCES",
      { data: "package:" + Application.applicationId },
    );
}
