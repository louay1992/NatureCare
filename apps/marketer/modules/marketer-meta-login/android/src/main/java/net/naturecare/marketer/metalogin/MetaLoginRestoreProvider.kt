package net.naturecare.marketer.metalogin

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import com.facebook.FacebookSdk

/**
 * Runs when Android starts the marketer app's process, before any screen. If a consent was open in the Facebook app when
 * Android ended the process, FacebookActivity is about to be recreated to receive Facebook's answer, and it stops the
 * app without an app id. This puts the app id and Client Token back (in memory only). The answer itself finds no
 * waiting screen in the new process, so the token is dropped; the app then asks the server what became of the attempt.
 * Without an open consent it does nothing: the SDK stays off at every other start.
 */
class MetaLoginRestoreProvider : ContentProvider() {
  override fun onCreate(): Boolean {
    val appContext = context ?: return true
    runCatching {
      PendingConsentStore.read(appContext, System.currentTimeMillis())?.let { pending ->
        FacebookSdk.setApplicationId(pending.appId)
        FacebookSdk.setClientToken(pending.clientToken)
      }
    }
    return true
  }

  override fun query(
    uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?,
  ): Cursor? = null

  override fun getType(uri: Uri): String? = null

  override fun insert(uri: Uri, values: ContentValues?): Uri? = null

  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0

  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0
}
