package net.naturecare.marketer.tracking

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Build
import com.facebook.react.common.LifecycleState
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import java.lang.ref.WeakReference

class MarketerTrackingModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)
  override fun definition() = ModuleDefinition {
    Name("MarketerTracking")
    Events("onTrackingUpdate")
    OnCreate { current = WeakReference(this@MarketerTrackingModule) }
    OnDestroy { if (current?.get() === this@MarketerTrackingModule) current = null }
    Function("bind") { owner: String, binding: String -> TrackingStore(context).bind(owner,binding) }
    Function("configure") { enabled: Boolean, profit: Boolean -> TrackingStore(context).configure(enabled,profit) }
    Function("clear") { TrackingStore(context).clear() }
    Function("sync") { binding: String, json: String, asOf: String ->
      val raw = JSONArray(json)
      val rows = (0 until minOf(raw.length(), 100)).mapNotNull { TrackingOrder.parse(raw.getJSONObject(it)) }
      TrackingStore(context).sync("marketer",binding,rows,TrackingOrder.timestamp(asOf))
    }
    AsyncFunction("pinWidget") {
      val manager = AppWidgetManager.getInstance(context)
      if (Build.VERSION.SDK_INT < 26 || !manager.isRequestPinAppWidgetSupported) false
      else manager.requestPinAppWidget(ComponentName(context, TrackingWidget::class.java), null, null)
    }
  }
  companion object {
    private var current: WeakReference<MarketerTrackingModule>? = null
    fun isForeground() = current?.get()?.appContext?.reactContext?.lifecycleState == LifecycleState.RESUMED
    fun changed() { current?.get()?.sendEvent("onTrackingUpdate", emptyMap<String, Any>()) }
  }
}
