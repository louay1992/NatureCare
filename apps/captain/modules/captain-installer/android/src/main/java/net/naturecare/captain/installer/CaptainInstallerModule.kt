package net.naturecare.captain.installer

import android.content.pm.PackageManager
import android.content.pm.Signature
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.MessageDigest

/** Retains the original host's package/version/certificate checks before install. */
class CaptainInstallerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CaptainInstaller")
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
