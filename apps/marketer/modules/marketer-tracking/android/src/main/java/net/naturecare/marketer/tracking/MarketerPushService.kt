package net.naturecare.marketer.tracking

import com.google.firebase.messaging.RemoteMessage
import com.google.firebase.messaging.FirebaseMessagingService
import org.json.JSONObject

/** Completes in the FCM callback; no React runtime, auth refresh, socket or continuous service is needed. */
class MarketerPushService : FirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) = synchronized(TrackingStore.lock) {
    val data = message.data
    val store = TrackingStore(this)
    if (!store.accepts(data["app_scope"], data["binding_id"])) return@synchronized
    if (data["kind"] == "access_revoked") {
      // Silent: no notification. The open app syncs through the session check and shows its rejection screen; a closed
      // app finds out on its next start. The message carries no personal data and changes nothing by itself.
      MarketerTrackingModule.revoked()
      return@synchronized
    }
    if (data["kind"] == "order_tracking") {
      val row = try { TrackingOrder.parse(JSONObject(data["tracking"].orEmpty())) } catch (_: Exception) { null }
      if (row != null && store.accept(data["app_scope"], data["binding_id"], row)) {
        // Turning off the ongoing live card must not turn off ordinary order
        // notifications. Binding validation and revision checks still run first.
        if (!store.enabled()) TrackingPresentation.generic(this,data)
        MarketerTrackingModule.changed()
      }
    } else {
      TrackingPresentation.generic(this, data)
      MarketerTrackingModule.changed()
    }
  }
}
