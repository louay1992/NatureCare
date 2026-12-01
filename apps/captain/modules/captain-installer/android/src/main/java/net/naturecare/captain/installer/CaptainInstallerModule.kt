package net.naturecare.captain.installer

import android.content.pm.PackageManager
import android.content.pm.Signature
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.MessageDigest
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import android.webkit.WebViewClient
import expo.modules.kotlin.Promise
import org.json.JSONArray
import org.json.JSONObject

/** Retains the original host's package/version/certificate checks before install. */
class CaptainInstallerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CaptainInstaller")
    AsyncFunction("pushState") { CaptainPushStore(requireNotNull(appContext.reactContext)).state() }
    AsyncFunction("flushPush") { CaptainPushStore(requireNotNull(appContext.reactContext)).sync() }
    AsyncFunction("savePushBinding") { id: String, secret: String, token: String, owner: String, binding: String, generation: Double ->
      CaptainPushStore(requireNotNull(appContext.reactContext)).bind(id, secret, token, owner, binding, generation.toLong())
      true
    }
    AsyncFunction("setNotificationPrivacy") { hideAmounts: Boolean ->
      CaptainPushService.setHideAmounts(requireNotNull(appContext.reactContext), hideAmounts)
      true
    }
    AsyncFunction("clearPushBinding") {
      CaptainPushStore(requireNotNull(appContext.reactContext)).clear()
      true
    }
    AsyncFunction("legacyState") { promise: Promise ->
      // A local, script-free document at the OLD origin reads only known keys.
      // Never load a remote page, expose a JS bridge, or clear the old WebView data.
      val context = requireNotNull(appContext.reactContext)
      Handler(Looper.getMainLooper()).post {
        val view = WebView(context)
        var done = false
        fun finish(value: Map<String, Any?>) {
          if (done) return
          done = true
          view.destroy()
          promise.resolve(value)
        }
        view.settings.javaScriptEnabled = true
        view.settings.domStorageEnabled = true
        view.settings.blockNetworkLoads = true
        view.webViewClient = object : WebViewClient() {
          override fun onPageFinished(v: WebView, url: String?) {
            v.evaluateJavascript("""JSON.stringify({session:localStorage.getItem('sb-captain-auth'),signedOut:!!localStorage.getItem('sb-captain-auth-signed-out')})""") { raw ->
              try {
                val parsed = JSONObject(JSONArray("[" + raw + "]").getString(0))
                val session = if (parsed.isNull("session")) null else parsed.getString("session").takeIf { it.length <= 65536 }
                finish(mapOf("session" to session, "signedOut" to parsed.optBoolean("signedOut"), "read" to true))
              } catch (_: Exception) { finish(mapOf("read" to false)) }
            }
          }
        }
        view.loadDataWithBaseURL(BuildConfig.APP_ORIGIN + "/captain", "<!doctype html><html></html>", "text/html", "UTF-8", null)
        Handler(Looper.getMainLooper()).postDelayed({ finish(mapOf("read" to false)) }, 10000)
      }
    }
    AsyncFunction("verifyApk") { uri: String, expectedPackage: String, expectedCode: Double, expectedName: String ->
      val context = requireNotNull(appContext.reactContext)
      val parsed = Uri.parse(uri)
      require(parsed.scheme == "file") { "ملف التحديث غير صالح" }
      val file = File(requireNotNull(parsed.path)).canonicalFile
      require(file.isFile && file.path.startsWith(context.cacheDir.canonicalPath + File.separator)) { "ملف التحديث خارج مجلد التطبيق" }
      val manager = context.packageManager
      val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
      @Suppress("DEPRECATION")
      val installed = manager.getPackageInfo(context.packageName, flags)
      @Suppress("DEPRECATION")
      val archive = requireNotNull(manager.getPackageArchiveInfo(file.path, flags)) { "ملف التحديث غير صالح للتثبيت" }
      @Suppress("DEPRECATION")
      val current = if (Build.VERSION.SDK_INT >= 28) installed.longVersionCode else installed.versionCode.toLong()
      @Suppress("DEPRECATION")
      val code = if (Build.VERSION.SDK_INT >= 28) archive.longVersionCode else archive.versionCode.toLong()
      require(context.packageName == expectedPackage && archive.packageName == expectedPackage && code == expectedCode.toLong() && code > current && archive.versionName == expectedName) { "هذا الملف ليس تحديثًا مناسبًا للتطبيق" }
      @Suppress("DEPRECATION")
      val own = if (Build.VERSION.SDK_INT >= 28) installed.signingInfo?.apkContentsSigners else installed.signatures
      @Suppress("DEPRECATION")
      val received = if (Build.VERSION.SDK_INT >= 28) archive.signingInfo?.apkContentsSigners else archive.signatures
      require(!own.isNullOrEmpty() && !received.isNullOrEmpty() && signerSet(own) == signerSet(received)) { "شهادة ملف التحديث غير مطابقة للتطبيق المثبت" }
      require((archive.applicationInfo?.minSdkVersion ?: Int.MAX_VALUE) <= Build.VERSION.SDK_INT) { "هذا التحديث لا يتوافق مع إصدار Android على جهازك" }
      true
    }
  }
  private fun signerSet(signatures: Array<out Signature>): Set<String> = signatures.map { signature ->
    MessageDigest.getInstance("SHA-256").digest(signature.toByteArray()).joinToString("") { "%02x".format(it) }
  }.toSet()
}
