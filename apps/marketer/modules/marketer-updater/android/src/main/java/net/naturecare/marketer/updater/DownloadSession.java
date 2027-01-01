package net.naturecare.marketer.updater;

import java.io.File;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.HttpsURLConnection;

/** One instance per download. A pause racing with completion can only affect this instance. */
final class DownloadSession {
  private final AtomicBoolean paused = new AtomicBoolean();
  volatile HttpsURLConnection connection;

  boolean isPaused() {
    return paused.get();
  }

  HttpsURLConnection pause() {
    return paused.compareAndSet(false, true) ? connection : null;
  }

  // Called only after validating the release identity. The package reader expects an APK filename.
  static File partial(File dir, int code, String sha256) {
    File part = new File(dir, code + "-" + sha256 + ".part.apk");
    File[] files = dir.listFiles();
    if (files != null) {
      for (File file : files) {
        String name = file.getName();
        if (!file.equals(part) && (name.endsWith(".part.apk") || name.endsWith(".part") ||
            name.equals("download.partial.apk"))) {
          file.delete();
        }
      }
    }
    return part;
  }
}
