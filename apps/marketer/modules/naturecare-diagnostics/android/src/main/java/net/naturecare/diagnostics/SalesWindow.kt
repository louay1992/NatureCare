package net.naturecare.diagnostics

import android.app.Activity
import android.app.ActivityManager
import android.app.AlertDialog
import android.app.ApplicationExitInfo
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Parcel
import android.os.SystemClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

// No payloads, Android bundle keys, process identifiers or user data go to diagnostics.
private class SalesWindowEvent : RuntimeException()
private val observer = Executors.newSingleThreadExecutor { r ->
  Thread(r, "sales-window").apply { isDaemon = true }
}
private fun report(operation: String) {
  observer.execute { runCatching { NativeDiagnostics.capture(SalesWindowEvent(), operation) } }
}

internal object StateBudget {
  const val LIMIT = 192 * 1024
  fun size(value: Bundle): Int {
    val parcel = Parcel.obtain()
    return try { parcel.writeBundle(value); parcel.dataSize() } finally { parcel.recycle() }
  }

  // This activity never passes its instance state to React on restore. Keep small
  // entries and remove just the largest sections needed for Binder headroom.
  // Never truncate the vault, contact an API, or change any other activity's state.
  fun trim(state: Bundle): String? {
    val total = size(state)
    if (total <= LIMIT) return null
    val keys = state.keySet().toList()
    val sizes = keys.map { key ->
      val rest = Bundle(state)
      rest.remove(key)
      key to (total - size(rest))
    }.sortedByDescending { it.second }
    val kind = when (sizes.firstOrNull()?.first) {
      "android:viewHierarchyState" -> "view"
      "androidx.lifecycle.BundlableSavedStateRegistry.key" -> "registry"
      "android:support:fragments" -> "fragments"
      else -> "other"
    }
    var remaining = total
    for ((key, bytes) in sizes) {
      if (remaining <= LIMIT) break
      state.remove(key)
      remaining -= bytes
      if (remaining <= LIMIT) remaining = size(state)
    }
    return "window.state." + kind + "." + when {
      total >= 1024 * 1024 -> "over1m"
      total >= 512 * 1024 -> "over512k"
      else -> "over192k"
    }
  }
}

class SalesHealthModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SalesHealth")
    Function("painted") { SalesWindow.lastFrame = SystemClock.uptimeMillis() }
  }
}

/** Foreground only. If JS is stuck but Android can still draw, offer a native way back.
 * A heartbeat is sent from a JS animation frame, not from an independent background timer. */
class SalesWindow(private val activity: Activity, private val reload: () -> Unit) {
  companion object {
    @Volatile internal var lastFrame = 0L
    private val checkedExit = AtomicBoolean()
  }
  private val handler = Handler(Looper.getMainLooper())
  private var foreground = false
  private var since = 0L
  private var dialog: AlertDialog? = null
  private var reported = false

  fun limitState(state: Bundle) {
    runCatching { StateBudget.trim(state) }.onSuccess { it?.let(::report) }
      .onFailure { report("window.state.measure_failed") }
  }

  fun resume() {
    pause()
    since = SystemClock.uptimeMillis()
    foreground = true
    reported = false
    val decor = activity.window.decorView
    decor.requestLayout()
    decor.postInvalidateOnAnimation()
    handler.postDelayed(check, 4_000)
    if (Build.VERSION.SDK_INT >= 30 && checkedExit.compareAndSet(false, true)) {
      val app = activity.applicationContext
      observer.execute {
        runCatching {
          val exits = app.getSystemService(ActivityManager::class.java)
            ?.getHistoricalProcessExitReasons(app.packageName, 0, 5)
          val last = exits?.firstOrNull { it.processName == app.packageName } ?: return@runCatching
          val prefs = app.getSharedPreferences("nc_window_health", 0)
          if (last.timestamp <= prefs.getLong("observed", 0)) return@runCatching
          prefs.edit().putLong("observed", last.timestamp).apply()
          when (last.reason) {
            ApplicationExitInfo.REASON_ANR -> report("window.exit.anr")
            ApplicationExitInfo.REASON_LOW_MEMORY -> report("window.exit.low_memory")
            else -> Unit
          }
        }
      }
    }
  }

  fun pause() {
    foreground = false
    handler.removeCallbacks(check)
    dialog?.dismiss()
    dialog = null
  }

  private val check = object : Runnable {
    override fun run() {
      if (!foreground || activity.isFinishing || activity.isDestroyed) return
      val now = SystemClock.uptimeMillis()
      val frame = lastFrame
      val stalled = now - maxOf(since, frame) >= (if (frame == 0L) 30_000L else 14_000L)
      if (!stalled) {
        if (dialog != null) {
          dialog?.dismiss()
          dialog = null
        }
        reported = false
      } else if (dialog == null && activity.hasWindowFocus()) {
        if (!reported) report("window.unresponsive")
        reported = true
        dialog = AlertDialog.Builder(activity)
          .setTitle("تأخر عرض التطبيق")
          .setMessage("يمكنكِ الانتظار أو إعادة فتح الواجهة. قد تفقدين التعديلات غير المحفوظة. إذا أرسلتِ طلباً، تحقّقي من «طلباتي» قبل تكراره.")
          .setNegativeButton("انتظار") { _, _ -> defer() }
          .setPositiveButton("إعادة فتح الواجهة") { _, _ ->
            defer()
            if (foreground) runCatching(reload).onFailure { report("window.recovery_failed") }
          }
          .setOnCancelListener { defer() }
          .show()
      }
      handler.postDelayed(this, 2_000)
    }
  }

  private fun defer() {
    dialog = null
    since = SystemClock.uptimeMillis()
  }
}
