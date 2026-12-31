package net.naturecare.captain.installer

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.RemoteMessage
import com.google.firebase.messaging.FirebaseMessagingService
import net.naturecare.captain.installer.ring.RingNotices
import net.naturecare.captain.installer.ring.Ringer

/** Displays authenticated data-only FCM messages without starting JS or refreshing an auth token. */
class CaptainPushService : FirebaseMessagingService() {
  override fun onNewToken(token: String) {
    super.onNewToken(token)
    CaptainPushStore(this).tokenChanged(token)
  }
  override fun onMessageReceived(message: RemoteMessage) {
    val d = message.data
    val store = CaptainPushStore(this)
    if (!store.accepts(d["app_scope"], d["binding_id"])) return
    store.received()
    // A fast order's offer rings by rules of its own, and its end silences it.
    if (d["kind"] in Ringer.KINDS) { Ringer.get(this).hear(d); return }
    channel(this)
    if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) return
    val origin = Uri.parse(BuildConfig.APP_ORIGIN)
    val requested = Uri.parse(d["url"].orEmpty())
    val tag = d["tag"].orEmpty()
    val exchange = CaptainPushStore.exchangeTag.matchEntire(tag)
    if (tag.startsWith("exchange:") && exchange == null) return
    val link = if (exchange != null)
      origin.buildUpon().path("/captain").clearQuery().fragment(null)
        .appendQueryParameter("exchange", exchange.groupValues[1])
        .appendQueryParameter("event", exchange.groupValues[2]).build()
    else if (requested.isRelative && requested.path in listOf("/captain", "/captain.html"))
      origin.buildUpon().path("/captain").encodedQuery(requested.encodedQuery).build()
      else origin.buildUpon().path("/captain").build()
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
    launch.action = Intent.ACTION_VIEW; launch.data = link
    launch.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val id = (d["tag"]?.takeIf { it.isNotBlank() } ?: message.messageId ?: System.nanoTime().toString()).hashCode()
    val click = PendingIntent.getActivity(this, id, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val icon = resources.getIdentifier("notification_icon", "drawable", packageName).takeIf { it != 0 }
      ?: applicationInfo.icon
    val title = d["title"].orEmpty().take(200)
    val body = d["body"].orEmpty().take(4000)
    // Lock-screen privacy: the public version never carries amounts. With "hide amounts" on (the default) the
    // notification itself is masked as well, so nothing readable appears on a lock screen set to show all content.
    val hide = hideAmounts(this)
    val shownTitle = if (hide) maskAmounts(title) else title
    val shownBody = if (hide) maskAmounts(body) else body
    val public = NotificationCompat.Builder(this, CHANNEL).setSmallIcon(icon)
      .setContentTitle(maskAmounts(title)).setContentText(maskAmounts(body)).build()
    val notification = NotificationCompat.Builder(this, CHANNEL).setSmallIcon(icon)
      .setContentTitle(shownTitle).setContentText(shownBody)
      .setStyle(NotificationCompat.BigTextStyle().bigText(shownBody)).setContentIntent(click)
      .setAutoCancel(true).setPriority(NotificationCompat.PRIORITY_HIGH)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(public)
    // Logout and notification receipt share a binding check immediately before presentation.
    store.presentIfAccepted(d["app_scope"], d["binding_id"]) {
      try {
        if (exchange == null) NotificationManagerCompat.from(this).notify(id, notification.build())
        else if (store.rememberExchange(tag, d["binding_id"].orEmpty())) {
          NotificationManagerCompat.from(this).notify(tag, id, notification.build())
        }
        RingNotices.sounded()
      } catch (_: SecurityException) { }
    }
  }
  companion object {
    const val CHANNEL = "delivery_updates"
    fun channel(context: Context) {
      if (Build.VERSION.SDK_INT >= 26) context.getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(CHANNEL, "تحديثات الطلبات والحساب", NotificationManager.IMPORTANCE_HIGH).apply { enableVibration(true) })
    }
    private const val PREFS = "native-push-v1"
    // An amount is a number with thousands separators or decimals, or any number next to a currency word or sign.
    private val currency = "(?:ل\\.?\\s?س\\.?|ليرة|SYP|\\$|USD)"
    private val number = "[0-9٠-٩][0-9٠-٩,٬.،]*"
    private val amountPattern = Regex("$number\\s*$currency|$currency\\s*$number|[0-9٠-٩]{1,3}(?:[,٬][0-9٠-٩]{3})+(?:[.،][0-9٠-٩]+)?")
    fun maskAmounts(text: String): String = amountPattern.replace(text) { m ->
      val cur = Regex(currency).find(m.value)?.value
      if (cur == null) "••••" else if (m.value.trimStart().startsWith(cur)) "$cur ••••" else "•••• $cur"
    }
    fun hideAmounts(context: Context): Boolean = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("hide_amounts", true)
    fun setHideAmounts(context: Context, value: Boolean) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("hide_amounts", value).apply()
    }
  }
}
