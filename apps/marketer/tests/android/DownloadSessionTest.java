package net.naturecare.marketer.updater;

import java.io.File;
import java.net.URI;
import javax.net.ssl.HttpsURLConnection;
import java.util.concurrent.atomic.AtomicReference;

// Pure JVM regression. Keep the old reference to reproduce a pause interrupted by finish/start.
public final class DownloadSessionTest {
  public static void main(String[] args) throws Exception {
    AtomicReference<DownloadSession> current = new AtomicReference<>();
    DownloadSession first = new DownloadSession();
    current.set(first);
    DownloadSession late = current.get();
    current.set(null);
    late.pause();
    DownloadSession next = new DownloadSession();
    current.set(next);
    check(!next.isPaused(), "a pause after finish reached the next download");

    DownloadSession stale = current.getAndSet(new DownloadSession());
    HttpsURLConnection newConnection = (HttpsURLConnection) URI.create("https://localhost/").toURL().openConnection();
    current.get().connection = newConnection;
    check(stale.pause() == null && !current.get().isPaused(), "stale pause reached the new connection");
    check(current.get().pause() == newConnection && current.get().isPaused(), "current pause lost");
    check(current.get().pause() == null, "connection disconnected twice");

    File dir = new File(args[0]);
    String digest = "a".repeat(64);
    File kept = new File(dir, "20100-" + digest + ".part.apk");
    File ready = new File(dir, "update.apk");
    File[] obsolete = {new File(dir, "download.partial.apk"), new File(dir, "20100-" + digest + ".part"),
      new File(dir, "20099-" + digest + ".part.apk"), new File(dir, "20100-" + "b".repeat(64) + ".part.apk")};
    for (File file : obsolete) check(file.createNewFile(), "fixture");
    check(ready.createNewFile() && kept.createNewFile(), "fixture");
    check(DownloadSession.partial(dir, 20100, digest).equals(kept), "archive lacks .apk suffix");
    check(ready.exists() && kept.exists(), "discarded current update");
    for (File file : obsolete) check(!file.exists(), "obsolete partial survived");
  }

  private static void check(boolean ok, String message) {
    if (!ok) throw new AssertionError(message);
  }
}
