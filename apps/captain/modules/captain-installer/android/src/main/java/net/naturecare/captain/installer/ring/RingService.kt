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
    ContextCompat.registerReceiver(this, opened, IntentFilter(Intent.ACTION_USER_PRESENT), ContextCompat.RECEIVER_NOT_EXPORTED)
  }
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int { ringer.serve(this); return START_STICKY }
  override fun onDestroy() { unregisterReceiver(opened); ringer.left(this); super.onDestroy() }
  override fun onBind(intent: Intent?): IBinder? = null

  /** False when the phone does not allow it: brought back by the system, the service may not come to the front again. */
  fun show(id: Int, notice: Notification): Boolean = try {
    ServiceCompat.startForeground(this, id, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); true
  } catch (problem: RuntimeException) { NativeDiagnostics.capture(problem, "ring.foreground"); false }

  fun finish() { ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE); stopSelf() }
}
