package net.naturecare.marketer.updater

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import androidx.core.content.FileProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HttpsURLConnection

class MarketerUpdateProvider : FileProvider()

class MarketerUpdaterModule : Module() {
  private val downloading = AtomicBoolean(false)
  private val context get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("MarketerUpdater")
    Events("downloadProgress")

    AsyncFunction("installedVersion") {
      val current = installed()
      if (validSigner(current)) versionCode(current).toInt() else null
    }
    AsyncFunction("unmeteredWifi") { onWifi() }
    AsyncFunction("download") { version: String, code: Int, size: Int, sha256: String, wifiOnly: Boolean ->
      require(downloading.compareAndSet(false, true)) { "An update is already downloading" }
      try {
        prepare(version, code, size.toLong(), sha256, wifiOnly)
        true
      } finally {
        downloading.set(false)
      }
    }
    AsyncFunction("canInstall") {
      Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls()
    }
    AsyncFunction("openInstallSettings") {
      context.startActivity(
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$PACKAGE"))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }
    AsyncFunction("install") { version: String, code: Int, size: Int, sha256: String ->
      require(!downloading.get())
      val file = File(updateDirectory(), APK)
      verifyFile(file, version, code, size.toLong(), sha256)
      require(Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls())
      val uri = FileProvider.getUriForFile(context, "$PACKAGE.marketer-updater", file)
      context.startActivity(Intent(Intent.ACTION_VIEW)
        .setDataAndType(uri, "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION))
    }
  }

  private fun prepare(version: String, code: Int, size: Long, sha256: String, wifiOnly: Boolean) {
    validateIdentity(version, code, size, sha256)
    val dir = updateDirectory()
    val apk = File(dir, APK)
    if (apk.isFile && runCatching { verifyFile(apk, version, code, size, sha256) }.isSuccess) return
    val part = File(dir, "download.partial.apk")
    part.delete()
    require(dir.usableSpace > size + 8L * 1024 * 1024) { "Insufficient space for the APK" }

    if (wifiOnly) require(onWifi())
    val start = if (supervisor)
      URL("https://github.com/louay1992/NatureCare/releases/download/supervisor-v$version/NatureCare-Supervisor-$version.apk")
    else URL("https://github.com/louay1992/NatureCare/releases/download/marketer-v$version/NatureCare-Marketer-$version.apk")
    val startedAt = SystemClock.elapsedRealtime()
    try {
      val hash = MessageDigest.getInstance("SHA-256")
      val connection = connect(start)
      try {
        val advertised = connection.contentLengthLong
        require(advertised < 0 || advertised == size) { "APK size mismatch" }
        connection.inputStream.buffered().use { input ->
          part.outputStream().buffered().use { out ->
            val buffer = ByteArray(64 * 1024)
            var bytes = 0L
            var emittedAt = 0L
            while (true) {
              val now = SystemClock.elapsedRealtime()
              require(now - startedAt < 10 * 60 * 1000) { "APK download timed out" }
              val n = input.read(buffer)
              if (n < 0) break
              bytes += n
              require(bytes <= size) { "APK size mismatch" }
              if (now - emittedAt >= 300 || bytes == size) {
                if (wifiOnly) require(onWifi()) { "Unmetered Wi-Fi disconnected" }
                sendEvent("downloadProgress", mapOf("fraction" to bytes.toDouble() / size))
                emittedAt = now
              }
              out.write(buffer, 0, n)
              hash.update(buffer, 0, n)
            }
            require(bytes == size && hex(hash.digest()) == sha256) { "APK integrity mismatch" }
          }
        }
      } finally {
        connection.disconnect()
      }
      verifyArchive(part, version, code)
      require(part.renameTo(apk)) { "Could not prepare the APK" }
    } finally {
      part.delete()
    }
  }

  private fun onWifi(): Boolean {
    val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    val network = manager.getNetworkCapabilities(manager.activeNetwork) ?: return false
    return network.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
      network.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) &&
      network.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
  }

  private fun connect(start: URL): HttpsURLConnection {
    var url = start
    repeat(5) {
      require(url.protocol == "https" && url.host in HOSTS && url.userInfo == null && url.port in setOf(-1, 443))
      val connection = url.openConnection() as HttpsURLConnection
      try {
        connection.connectTimeout = 15_000
        connection.readTimeout = 25_000
        connection.instanceFollowRedirects = false
        connection.useCaches = false
        connection.setRequestProperty("Accept-Encoding", "identity")
        val status = connection.responseCode
        if (status == 200) return connection
        require(status in setOf(301, 302, 303, 307, 308)) { "APK download failed" }
        url = URL(url, requireNotNull(connection.getHeaderField("Location")))
      } catch (error: Exception) {
        connection.disconnect()
        throw error
      }
      connection.disconnect()
    }
    error("Too many APK redirects")
  }

  private fun verifyFile(file: File, version: String, code: Int, size: Long, sha256: String) {
    validateIdentity(version, code, size, sha256)
    require(file.isFile && file.length() == size) { "APK is missing or incomplete" }
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buffer = ByteArray(64 * 1024)
      while (true) {
        val n = input.read(buffer)
        if (n < 0) break
        digest.update(buffer, 0, n)
      }
    }
    require(hex(digest.digest()) == sha256) { "APK integrity mismatch" }
    verifyArchive(file, version, code)
  }

  private fun validateIdentity(version: String, code: Int, size: Long, sha256: String) {
    require(version.matches(Regex("[1-9][0-9]{0,4}\\.(0|[1-9][0-9]?)\\.(0|[1-9][0-9]?)")))
    val (major, minor, patch) = version.split(".").map(String::toInt)
    require(code == major * 10000 + minor * 100 + patch)
    require(size in 1L..(220L * 1024 * 1024) && sha256.matches(Regex("[0-9a-f]{64}")))
    val own = installed()
    require(context.packageName == PACKAGE && validSigner(own) && versionCode(own) < code)
  }

  private fun updateDirectory() = File(context.cacheDir, "marketer-updates").apply {
    check(isDirectory || mkdirs()) { "Could not open the update cache" }
  }

  @Suppress("DEPRECATION")
  private fun verifyArchive(file: File, version: String, code: Int) {
    val archive = requireNotNull(context.packageManager.getPackageArchiveInfo(file.path, flags()))
    require(archive.packageName == PACKAGE && archive.versionName == version && versionCode(archive) == code.toLong())
    require(validSigner(archive)) { "APK signer mismatch" }
    require((archive.applicationInfo?.minSdkVersion ?: Int.MAX_VALUE) <= Build.VERSION.SDK_INT)
  }

  @Suppress("DEPRECATION")
  private fun installed() = context.packageManager.getPackageInfo(context.packageName, flags())

  @Suppress("DEPRECATION")
  private fun flags() =
    if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES

  @Suppress("DEPRECATION")
  private fun versionCode(info: PackageInfo) =
    if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()

  @Suppress("DEPRECATION")
  private fun validSigner(info: PackageInfo): Boolean {
    val signers = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
    val signature = signers?.singleOrNull() ?: return false
    return hex(MessageDigest.getInstance("SHA-256").digest(signature.toByteArray())) == CERTIFICATE
  }

  private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it.toInt() and 255) }

  // Only accept the package and pinned signing identity for the installed variant.
  private val supervisor get() = context.packageName == "net.naturecare.supervisor"
  private val PACKAGE get() = if (supervisor) "net.naturecare.supervisor" else "net.naturecare.marketer"
  private val CERTIFICATE get() = if (supervisor)
    "949e144dfc1db432e2a8658234bf8b3a1d2cd9be78f43ff23e76b53c9f6be1bd"
  else "f719c7c445aa07dd4845fc074eb197abb93e8bf527aebcc2b092ff41774f5b66"

  private companion object {
    const val APK = "update.apk"
    val HOSTS = setOf("github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com")
  }
}
