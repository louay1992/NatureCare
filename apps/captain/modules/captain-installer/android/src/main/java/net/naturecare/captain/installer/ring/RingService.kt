package net.naturecare.captain.installer.ring

import android.app.Notification
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import net.naturecare.diagnostics.NativeDiagnostics

/** What lets the phone ring with the app closed: while it is there, the phone neither ends nor mutes the app. [Ringer] decides everything. */
class RingService : Service() {
  private val ringer by lazy { Ringer.get(this) }
  private val opened = object : BroadcastReceiver() { override fun onReceive(context: Context, intent: Intent) = ringer.nudge() }

  override fun onCreate() {
    super.onCreate()
    // The part of the phone that draws the lock says this, and it is another app to Android: a receiver closed to others never hears it. No app can
    // say it in its place.
    ContextCompat.registerReceiver(this, opened, IntentFilter(Intent.ACTION_USER_PRESENT), ContextCompat.RECEIVER_EXPORTED)
  }
  /** The phone has seen a card since it last started this service. */
  private var seen = false
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int { seen = false; ringer.serve(this); return START_STICKY }
  override fun onDestroy() { unregisterReceiver(opened); ringer.left(this); super.onDestroy() }
  override fun onBind(intent: Intent?): IBinder? = null

  /** False when the phone does not allow it: brought back by the system, the service may not come to the front again. */
  fun show(id: Int, notice: Notification): Boolean {
    seen = true
    return try { ServiceCompat.startForeground(this, id, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); true }
    catch (problem: RuntimeException) { NativeDiagnostics.capture(problem, "ring.foreground"); false }
  }

  /** The phone ends the whole app when a service leaves before it has shown a card, so one whose offer is already gone shows [nothing] first. */
  fun finish(id: Int, nothing: () -> Notification) {
    if (!seen) show(id, nothing())
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE); stopSelf()
  }
}
