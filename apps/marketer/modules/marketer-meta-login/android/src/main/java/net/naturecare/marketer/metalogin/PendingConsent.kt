package net.naturecare.marketer.metalogin

import android.content.Context

/**
 * The Facebook app id and Client Token of a consent open in the Facebook app. Android may end the marketer app's process
 * while Facebook is in front; when Facebook returns, Android starts a new process and recreates FacebookActivity, which
 * needs the app id before anything else runs. Only these two public app identifiers are kept, never the user token, and
 * only for the life of the server's attempt.
 */
data class PendingConsent(val appId: String, val clientToken: String) {
  companion object {
    /** The server's attempt lives 15 minutes; after that there is nothing left to return to. */
    const val LIFETIME_MS = 15 * 60_000L
    private const val CLOCK_SKEW_MS = 60_000L

    fun restore(appId: String?, clientToken: String?, startedAt: Long, now: Long): PendingConsent? {
      if (appId == null || clientToken == null) return null
      if (startedAt <= 0L || startedAt > now + CLOCK_SKEW_MS || now - startedAt > LIFETIME_MS) return null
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
  private const val STARTED_AT = "startedAt"

  fun keep(context: Context, request: MetaLoginRequest, now: Long) {
    // Written at once (commit), so it is on disk before Android can end the process behind the Facebook app.
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit()
      .putString(APP_ID, request.appId)
      .putString(CLIENT_TOKEN, request.clientToken)
      .putLong(STARTED_AT, now)
      .commit()
  }

  fun forget(context: Context) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().clear().apply()
  }

  fun read(context: Context, now: Long): PendingConsent? {
    val stored = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
    if (!stored.contains(APP_ID)) return null
    val pending = PendingConsent.restore(
      stored.getString(APP_ID, null), stored.getString(CLIENT_TOKEN, null), stored.getLong(STARTED_AT, 0L), now,
    )
    if (pending == null) forget(context)
    return pending
  }
}
