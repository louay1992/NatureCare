package net.naturecare.marketer.metalogin

import android.app.Activity
import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import android.os.Bundle
import com.facebook.FacebookSdk

/**
 * Runs when Android starts the marketer app's process, before any screen. If a consent was open in the Facebook app when
 * Android ended the process, FacebookActivity is about to be recreated to receive Facebook's answer, and it stops the
 * app without an app id. This puts the app id and Client Token back (in memory only). The answer itself finds no
 * waiting screen in the new process, so the token is dropped; the app then asks the server what became of the attempt.
 * Once Facebook's screen is destroyed after finishing, the kept identifiers are cleared; that does not depend on React
 * Native, which may not be ready to deliver the answer to the module yet. A new consent ends this watch before keeping
 * its own identifiers. Without an open consent it does nothing: the SDK stays off.
 */
class MetaLoginRestoreProvider : ContentProvider() {
  override fun onCreate(): Boolean {
    val appContext = context ?: return true
    runCatching {
      PendingConsentStore.read(appContext)?.let { pending ->
        FacebookSdk.setApplicationId(pending.appId)
        FacebookSdk.setClientToken(pending.clientToken)
        (appContext.applicationContext as? Application)?.let { app ->
          val watch = ForgetWhenConsentEnds(app)
          app.registerActivityLifecycleCallbacks(watch)
          RestoredConsentWatch.started { app.unregisterActivityLifecycleCallbacks(watch) }
        }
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

/**
 * Clears the kept identifiers when Facebook's screen is destroyed after finishing in a recreated process, then stops
 * listening. A new
 * consent stops it first (RestoredConsentWatch), so it never clears the identifiers of a consent it did not restore.
 */
private class ForgetWhenConsentEnds(private val app: Application) : Application.ActivityLifecycleCallbacks {
  override fun onActivityDestroyed(activity: Activity) {
    if (!PendingConsent.consentEnded(activity.javaClass.name, activity.isFinishing)) return
    runCatching { PendingConsentStore.forget(app) }
    RestoredConsentWatch.end()
    app.unregisterActivityLifecycleCallbacks(this)
  }

  override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit
  override fun onActivityStarted(activity: Activity) = Unit
  override fun onActivityResumed(activity: Activity) = Unit
  override fun onActivityPaused(activity: Activity) = Unit
  override fun onActivityStopped(activity: Activity) = Unit
  override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
}
