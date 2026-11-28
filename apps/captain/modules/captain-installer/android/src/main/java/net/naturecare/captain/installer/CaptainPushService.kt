package net.naturecare.captain.installer

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

/** Displays authenticated data-only FCM messages without starting JS or refreshing an auth token. */
class CaptainPushService : ExpoFirebaseMessagingService() {
  override fun onNewToken(token: String) {
    super.onNewToken(token)
    CaptainPushStore(this).tokenChanged(token)
  }
  override fun onMessageReceived(message: RemoteMessage) {
    val d = message.data
    val store = CaptainPushStore(this)
    if (!store.accepts(d["app_scope"], d["binding_id"])) return
    store.received()
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(
      NotificationChannel(CHANNEL, "تحديثات الطلبات والحساب", NotificationManager.IMPORTANCE_HIGH).apply { enableVibration(true) })
    if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) return
    val origin = Uri.parse(BuildConfig.APP_ORIGIN)
    val requested = Uri.parse(d["url"].orEmpty())
    val link = if (requested.isRelative && requested.path in listOf("/captain", "/captain.html"))
      origin.buildUpon().path(requested.path).encodedQuery(requested.encodedQuery).build()
      else origin.buildUpon().path("/captain").build()
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
    launch.action = Intent.ACTION_VIEW; launch.data = link
    launch.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val id = (d["tag"]?.takeIf { it.isNotBlank() } ?: message.messageId ?: System.nanoTime().toString()).hashCode()
    val click = PendingIntent.getActivity(this, id, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val icon = resources.getIdentifier("notification_icon", "drawable", packageName).takeIf { it != 0 }
      ?: applicationInfo.icon
    val body = d["body"].orEmpty().take(4000)
    val notification = NotificationCompat.Builder(this, CHANNEL).setSmallIcon(icon)
      .setContentTitle(d["title"].orEmpty().take(200)).setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body)).setContentIntent(click)
      .setAutoCancel(true).setPriority(NotificationCompat.PRIORITY_HIGH).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
    // Logout and notification receipt share a binding check immediately before presentation.
    store.presentIfAccepted(d["app_scope"], d["binding_id"]) {
      try { NotificationManagerCompat.from(this).notify(id, notification.build()) } catch (_: SecurityException) { }
    }
  }
  companion object { const val CHANNEL = "delivery_updates" }
}
