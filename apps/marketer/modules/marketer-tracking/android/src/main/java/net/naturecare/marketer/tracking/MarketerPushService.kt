package net.naturecare.marketer.tracking

import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService
import org.json.JSONObject

/** Completes in the FCM callback; no React runtime, auth refresh, socket or continuous service is needed. */
class MarketerPushService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) = synchronized(TrackingStore.lock) {
    val data = message.data
    val store = TrackingStore(this)
    if (!store.accepts(data["app_scope"], data["binding_id"])) return@synchronized
    if (data["kind"] == "order_tracking") {
      val row = try { TrackingOrder.parse(JSONObject(data["tracking"].orEmpty())) } catch (_: Exception) { null }
      if (row != null && store.accept(data["app_scope"], data["binding_id"], row)) MarketerTrackingModule.changed()
    } else {
      TrackingPresentation.generic(this, data)
      MarketerTrackingModule.changed()
    }
  }
}
