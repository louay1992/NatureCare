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
  let reached = false;
  for (const feed of feeds) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(feed, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) continue;
      const text = await response.text();
      if (text.length > 65536) continue;
      const manifest = JSON.parse(text);
      if (manifest.schema !== 1) continue;
      reached = true;
      const release = releaseFromManifest(
        manifest,
        Number(Application.nativeBuildVersion || 20100),
        Number(Platform.Version),
        origins,
      );
      if (release) return release;
    } catch {
      /* Try the existing alternate feed. */
    } finally {
      clearTimeout(timeout);
    }
  }
  if (!reached) throw Error("تعذّر الوصول إلى تحديثات التطبيق");
  return null;
}
export async function prepareApk(
  release: Release,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
) {
  if (Platform.OS !== "android" || config.preview)
    throw Error("التثبيت متاح في حزمة Android الأصلية");
  const file =
    (LegacyFiles.cacheDirectory || "") +
    "captain-update-" +
    release.versionCode +
    ".apk";
  if (signal?.aborted) throw Error("توقف التنزيل التلقائي");
  if (await matchesRelease(file, release)) {
    onProgress(100);
    return file;
  }
  await LegacyFiles.deleteAsync(file, { idempotent: true });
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
  const cancel = () => {
    void task.cancelAsync().catch(() => {});
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    if (signal?.aborted) throw Error("توقف التنزيل التلقائي");
    const result = await task.downloadAsync();
    if (!result || result.status !== 200) throw Error("تعذّر تنزيل التحديث");
    if (!(await matchesRelease(file, release)))
      throw Error("فشل التحقق من سلامة ملف التحديث");
    onProgress(100);
    return file;
  } catch (error) {
    await LegacyFiles.deleteAsync(file, { idempotent: true }).catch(() => {});
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

async function matchesRelease(file: string, release: Release) {
  try {
    const apk = new File(file);
    if (
      !apk.exists ||
      apk.size !== release.size ||
      (await apk.digest("SHA-256")).toLowerCase() !== release.sha256
    )
      return false;
    return await requireNativeModule<{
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
  } catch {
    return false;
  }
}

export async function installPreparedApk(file: string, release: Release) {
  if (Platform.OS !== "android" || config.preview)
    throw Error("التثبيت متاح في حزمة Android الأصلية");
  if (!(await matchesRelease(file, release)))
    throw Error("ملف التحديث غير صالح. نزّل التحديث مجددًا");
  const uri = await LegacyFiles.getContentUriAsync(file);
  await Intent.startActivityAsync("android.intent.action.VIEW", {
    data: uri,
    flags: 1,
    type: "application/vnd.android.package-archive",
  });
}

export async function installerSettings() {
  if (Platform.OS === "android")
    await Intent.startActivityAsync(
      "android.settings.MANAGE_UNKNOWN_APP_SOURCES",
      { data: "package:" + Application.applicationId },
    );
}
