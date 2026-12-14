package net.naturecare.marketer.tracking

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.graphics.drawable.IconCompat
import java.text.NumberFormat
import java.util.Locale

object TrackingPresentation {
  const val CHANNEL = "delivery_tracking"
  fun money(value: Double) = NumberFormat.getNumberInstance(Locale.US).apply { maximumFractionDigits = 2 }.format(value) + " ل.س"
  fun launch(context: Context, id: String?, url: String? = null): PendingIntent {
    val store = TrackingStore(context)
    val scheme = if (context.packageName == "net.naturecare.supervisor.preview") "naturecare-supervisor-preview" else "naturecare-${store.scope}"
    val uri = Uri.Builder().scheme(scheme).authority("tracking").appendQueryParameter("binding", store.binding())
    if (id != null) uri.appendQueryParameter("order", id)
    else if (url != null) uri.appendQueryParameter("destination", url)
    val intent = Intent(Intent.ACTION_VIEW, uri.build()).setClassName(context.packageName, "${context.packageName}.MainActivity")
      .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(context, (id ?: url ?: "home").hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
  private fun action(context: Context, id: String): PendingIntent {
    val intent = Intent(context, TrackingActionReceiver::class.java).setAction("nc.tracking.MUTE")
      .putExtra("order", id).putExtra("binding", TrackingStore(context).binding())
      .setData(Uri.parse("nc-tracking:mute/$id"))
    return PendingIntent.getBroadcast(context, id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
  fun channel(context: Context) {
    if (Build.VERSION.SDK_INT >= 26) context.getSystemService(NotificationManager::class.java).createNotificationChannel(
      NotificationChannel(CHANNEL, "متابعة التوصيل المباشرة", NotificationManager.IMPORTANCE_DEFAULT).apply {
        description = "حالة طلباتك أثناء التوصيل وتأكيد التسليم"; lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      })
  }
  fun cancel(context: Context, id: String) = NotificationManagerCompat.from(context).cancel("nc-tracking:$id", 1)
  fun cancelAll(context: Context, includeGeneric: Boolean = true) {
    val manager = context.getSystemService(NotificationManager::class.java)
    manager.activeNotifications.filter { it.tag?.startsWith("nc-tracking:") == true || (includeGeneric && it.tag?.startsWith("nc-generic:") == true) }
      .forEach { manager.cancel(it.tag, it.id) }
  }
  fun post(context: Context, row: TrackingOrder, alert: Boolean) {
    channel(context)
    val store = TrackingStore(context)
    if (!store.bound() || !store.enabled() || !row.visible() || store.muted(row.id)) return
    val statusText = if (row.status == "delivered" && store.showProfit() && row.recorded && row.profit != null)
      "${row.label} · ربحك ${money(row.profit)}" else row.label
    val title = "طلبك رقم ${row.number}"
    val palette = store.palette()
    val largeIcon=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888)
    val canvas=Canvas(largeIcon)
    canvas.drawRoundRect(0f,0f,96f,96f,26f,26f,Paint(Paint.ANTI_ALIAS_FLAG).apply { color=palette.to })
    context.getDrawable(TrackingRoute.icon(row.status))?.mutate()?.apply { setTint(palette.ink);setBounds(18,18,78,78);draw(canvas) }
    val route = TrackingRoute.states(row.status)
    val current = route.indexOf(row.status).coerceAtLeast(0)
    val note = if (store.showNotes() && row.status == "other") row.note else null
    val detail = listOfNotNull(statusText,note,route.joinToString(" ← ") { TrackingRoute.label(it) }).joinToString("\n")
    val safe = NotificationCompat.Builder(context, CHANNEL).setSmallIcon(R.drawable.nc_tracking_leaf)
      .setLargeIcon(largeIcon).setContentTitle(title).setContentText(row.label).setContentIntent(launch(context, row.id))
      .setColor(palette.to).setOngoing(!row.terminal).setProgress(if (row.terminal) 0 else route.lastIndex, current, false)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).build()
    val builder = NotificationCompat.Builder(context, CHANNEL).setSmallIcon(R.drawable.nc_tracking_leaf)
      .setLargeIcon(largeIcon).setContentTitle(title).setContentText(if (note.isNullOrBlank()) statusText else "$statusText · $note").setContentIntent(launch(context, row.id))
      .setColor(palette.to).setOnlyAlertOnce(!alert || !row.terminal)
      .setGroup("nc-live-orders").setOngoing(!row.terminal).setAutoCancel(row.terminal).setWhen(row.updatedAt).setShowWhen(true)
      .setPublicVersion(safe).setVisibility(if (store.showProfit() || store.showNotes()) NotificationCompat.VISIBILITY_PUBLIC else NotificationCompat.VISIBILITY_PRIVATE)
      .setDeleteIntent(action(context, row.id))
    if (!alert) builder.setSilent(true)
    if (!row.terminal) {
      builder.addAction(0, "إيقاف المتابعة", action(context, row.id)).setRequestPromotedOngoing(true).setShortCriticalText(if (row.status == "in_delivery") "توصيل" else "متابعة")
      if (Build.VERSION.SDK_INT >= 36) {
        val style = NotificationCompat.ProgressStyle().setProgress(current)
          .setStyledByProgress(false)
          .setProgressSegments(List(route.lastIndex) { NotificationCompat.ProgressStyle.Segment(1).setColor(palette.to) })
          .setProgressPoints((0..route.lastIndex).map { NotificationCompat.ProgressStyle.Point(it).setColor(palette.muted) })
          .setProgressTrackerIcon(IconCompat.createWithResource(context, TrackingRoute.icon(row.status)))
        builder.setStyle(style)
      } else builder.setProgress(route.lastIndex, current, false).setStyle(NotificationCompat.BigTextStyle().bigText(detail))
    } else builder.setTimeoutAfter(6 * 60 * 60 * 1000L).setStyle(NotificationCompat.BigTextStyle().bigText(detail))
    try { NotificationManagerCompat.from(context).notify("nc-tracking:${row.id}", 1, builder.build()) } catch (_: SecurityException) { }
  }
  fun generic(context: Context, data: Map<String, String>, foreground: Boolean = MarketerTrackingModule.isForeground()) {
    // Preserve the app's existing quiet foreground behaviour. The service still
    // emits onTrackingUpdate so the open screen refreshes without an extra banner.
    if (foreground) return
    channel(context)
    val tag = data["tag"].orEmpty().take(200)
    val builder = NotificationCompat.Builder(context, CHANNEL).setSmallIcon(R.drawable.nc_tracking_leaf)
      .setContentTitle(data["title"].orEmpty().take(200)).setContentText(data["body"].orEmpty().take(1000))
      .setContentIntent(launch(context, null, data["url"])).setAutoCancel(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
    try { NotificationManagerCompat.from(context).notify("nc-generic:$tag", 2, builder.build()) } catch (_: SecurityException) { }
  }
}
