package net.naturecare.marketer.tracking

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class TrackingActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == "nc.tracking.MUTE") {
      val id = intent.getStringExtra("order") ?: return
      TrackingStore(context).mute(id, intent.getStringExtra("binding"))
    }
  }
}
class TrackingBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action in setOf(Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED)) {
      // Restore the widget only; do not resurrect a dismissed ongoing notification after reboot.
      TrackingWidget.refresh(context)
    }
  }
}
