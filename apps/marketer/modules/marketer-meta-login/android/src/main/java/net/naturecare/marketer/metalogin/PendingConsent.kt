package net.naturecare.marketer.metalogin

import android.content.Context
import android.content.SharedPreferences
import java.util.concurrent.atomic.AtomicReference

/**
 * The Facebook app id and Client Token of a consent open in the Facebook app. Android may end the marketer app's process
 * while Facebook is in front; when Facebook returns, Android starts a new process and recreates FacebookActivity, which
 * needs the app id before anything else runs. That can happen long after the server's attempt ended (from the recent
 * apps), so the two values have no age limit. They are cleared:
 * - in the same process, when the answer reaches the module;
 * - in a recreated process, when Facebook's screen is destroyed there after finishing ([consentEnded]), whether or not
 *   React Native was ready to receive the answer;
 * - by the next consent, which replaces them.
 * If no finishing Facebook screen is destroyed in a recreated process, they stay until the next consent and are put
 * back in memory at each start. That happens when the app is reopened from its icon, a notification or a link
 * (MainActivity is singleTask, so Android removes the screens above it without recreating them), when the task is
 * dropped, or when the process ends after the screen finishes but before it is destroyed. Only these two
 * public app identifiers are kept, never the user token. Keeping them starts nothing: the SDK's own start-up provider,
 * automatic events and advertiser id are off (plugins/meta-login.js).
 */
data class PendingConsent(val appId: String, val clientToken: String) {
  companion object {
    private const val FACEBOOK_SCREEN = "com.facebook.FacebookActivity"

    /**
     * The consent is over when Facebook's own screen is destroyed after finishing. Any other destruction (a recreation,
     * Android reclaiming it while the Facebook app is in front) leaves it open.
     */
    fun consentEnded(activityClass: String, finishing: Boolean): Boolean = finishing && activityClass == FACEBOOK_SCREEN

    fun restore(appId: String?, clientToken: String?): PendingConsent? {
      if (appId == null || clientToken == null) return null
      val request = runCatching { MetaLoginRequest.parse(appId, clientToken, listOf("pages_show_list")) }.getOrNull() ?: return null
      return PendingConsent(request.appId, request.clientToken)
    }
  }
}

/**
 * The watch a restored consent left in this process (MetaLoginRestoreProvider): it clears the kept identifiers when
 * Facebook's screen is destroyed after finishing. A new consent ends it before keeping its own identifiers, so a late close of an older
 * Facebook screen can never clear them; the old consent is over once a new one can start.
 */
internal object RestoredConsentWatch {
  private val stop = AtomicReference<(() -> Unit)?>(null)

  fun started(stop: () -> Unit) = this.stop.set(stop)

  /** Ends the watch once; later calls find nothing to end. */
  fun end() = stop.getAndSet(null)?.invoke() ?: Unit
}

/** Private app storage for [PendingConsent]: written just before the Facebook app opens, cleared as described there. */
internal object PendingConsentStore {
  private const val FILE = "net.naturecare.marketer.metalogin.pending"
  private const val APP_ID = "appId"
  private const val CLIENT_TOKEN = "clientToken"

  fun keep(context: Context, request: MetaLoginRequest) = keep(context.getSharedPreferences(FILE, Context.MODE_PRIVATE), request)

  internal fun keep(stored: SharedPreferences, request: MetaLoginRequest) {
    RestoredConsentWatch.end()
    // Written at once (commit), so it is on disk before Android can end the process behind the Facebook app.
    stored.edit()
      .clear()
      .putString(APP_ID, request.appId)
      .putString(CLIENT_TOKEN, request.clientToken)
      .commit()
  }

  fun forget(context: Context) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().clear().apply()
  }

  fun read(context: Context): PendingConsent? {
    val stored = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
    if (!stored.contains(APP_ID)) return null
    val pending = PendingConsent.restore(stored.getString(APP_ID, null), stored.getString(CLIENT_TOKEN, null))
    if (pending == null) forget(context)
    return pending
  }
}
