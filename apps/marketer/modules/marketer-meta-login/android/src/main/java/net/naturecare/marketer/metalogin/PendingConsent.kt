package net.naturecare.marketer.metalogin

import android.content.Context

/**
 * The Facebook app id and Client Token of a consent open in the Facebook app. Android may end the marketer app's process
 * while Facebook is in front; when Facebook returns, Android starts a new process and recreates FacebookActivity, which
 * needs the app id before anything else runs. That can happen long after the server's attempt ended (from the recent
 * apps), so the two values have no age limit. In the same process they are cleared when the answer reaches the module.
 * In a recreated process they are cleared when Facebook's screen finishes ([consentEnded]), whether or not React
 * Native was ready to receive the answer. The next consent replaces them. If that screen never comes back (she leaves
 * the Facebook app another way and Android drops the task), they stay until the next consent and are put back in
 * memory at each start. Only these two public app identifiers are kept, never the user token. Keeping them starts
 * nothing: the SDK's own start-up provider, automatic events and advertiser id are off (plugins/meta-login.js).
 */
data class PendingConsent(val appId: String, val clientToken: String) {
  companion object {
    private const val FACEBOOK_SCREEN = "com.facebook.FacebookActivity"

    /** The consent is over once Facebook's own screen closes for good: a rotation or a trip away does not finish it. */
    fun consentEnded(activityClass: String, finishing: Boolean): Boolean = finishing && activityClass == FACEBOOK_SCREEN

    fun restore(appId: String?, clientToken: String?): PendingConsent? {
      if (appId == null || clientToken == null) return null
      val request = runCatching { MetaLoginRequest.parse(appId, clientToken, listOf("pages_show_list")) }.getOrNull() ?: return null
      return PendingConsent(request.appId, request.clientToken)
    }
  }
}

/** Private app storage for [PendingConsent]: written just before the Facebook app opens, cleared when its answer arrives. */
internal object PendingConsentStore {
  private const val FILE = "net.naturecare.marketer.metalogin.pending"
  private const val APP_ID = "appId"
  private const val CLIENT_TOKEN = "clientToken"

  fun keep(context: Context, request: MetaLoginRequest) {
    // Written at once (commit), so it is on disk before Android can end the process behind the Facebook app.
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit()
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
