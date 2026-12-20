package net.naturecare.marketer.tracking

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import java.lang.ref.WeakReference

class MarketerTrackingModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)
  @Volatile private var foreground = false
  override fun definition() = ModuleDefinition {
    Name("MarketerTracking")
    Events("onTrackingUpdate")
    OnCreate {
      current = WeakReference(this@MarketerTrackingModule)
      foreground = appContext.currentActivity?.hasWindowFocus() == true
    }
    OnActivityEntersForeground { foreground = true }
    OnActivityEntersBackground { foreground = false }
    OnDestroy { foreground = false; if (current?.get() === this@MarketerTrackingModule) current = null }
    Function("bind") { owner: String, binding: String -> TrackingStore(context).bind(owner,binding) }
    Function("configure") { enabled: Boolean, profit: Boolean, notes: Boolean, palette: String, reduced: Boolean -> TrackingStore(context).configure(enabled,profit,notes,palette,reduced) }
    Function("clear") { TrackingStore(context).clear() }
    // This receiver keeps the silent access_revoked signal silent (MarketerPushService); tracking.ts reports it.
    Function("accessSignal") { true }
    Function("sync") { binding: String, json: String, asOf: String ->
      val raw = JSONArray(json)
      val rows = (0 until minOf(raw.length(), 100)).mapNotNull { TrackingOrder.parse(raw.getJSONObject(it)) }
      TrackingStore(context).run { sync(scope, binding, rows, TrackingOrder.timestamp(asOf)) }
    }
    AsyncFunction("pinWidget") {
      val manager = AppWidgetManager.getInstance(context)
      if (Build.VERSION.SDK_INT < 26 || !manager.isRequestPinAppWidgetSupported) false
      else manager.requestPinAppWidget(ComponentName(context, TrackingWidget::class.java), null, null)
    }
  }
  companion object {
    @Volatile private var current: WeakReference<MarketerTrackingModule>? = null
    fun isForeground() = current?.get()?.foreground == true
    fun changed() { current?.get()?.sendEvent("onTrackingUpdate", emptyMap<String, Any>()) }
    fun revoked() { current?.get()?.sendEvent("onTrackingUpdate", mapOf("kind" to "access_revoked")) }
  }
}
