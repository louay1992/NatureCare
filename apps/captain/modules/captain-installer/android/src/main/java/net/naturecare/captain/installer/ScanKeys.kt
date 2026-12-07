package net.naturecare.captain.installer

import android.view.KeyEvent
import android.view.Window
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Which part of a volume-key press this is: the first down, a held repeat, or the release. Other keys: null. */
object ScanKeys {
  fun action(keyCode: Int, action: Int, repeatCount: Int): String? {
    if (keyCode != KeyEvent.KEYCODE_VOLUME_DOWN && keyCode != KeyEvent.KEYCODE_VOLUME_UP) return null
    return when (action) {
      KeyEvent.ACTION_DOWN -> if (repeatCount == 0) "down" else "repeat"
      KeyEvent.ACTION_UP -> "up"
      else -> null
    }
  }
}

/** Sits in front of the activity's window callback while the scanner is open: the volume keys become the scan trigger
 *  (and do not change the volume); every other event goes on unchanged. */
class ScanKeysCallback(val base: Window.Callback, private val emit: (String) -> Unit) : Window.Callback by base {
  @Volatile var active = true

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    val action = if (active) ScanKeys.action(event.keyCode, event.action, event.repeatCount) else null
    if (action == null) return base.dispatchKeyEvent(event)
    if (action != "repeat") emit(action)
    return true
  }
}

/** Holding a volume key works like holding the scan button (owner's decision, 7 December 2026). Armed by the barcode
 *  scanner only while it is open, the camera is live and the captain left the preference on; disarmed when it closes
 *  and whenever the app goes to the background. */
class CaptainScanKeysModule : Module() {
  private var armed: ScanKeysCallback? = null
  private var window: Window? = null

  override fun definition() = ModuleDefinition {
    Name("CaptainScanKeys")
    Events("onScanKey")
    AsyncFunction("arm") {
      val target = appContext.currentActivity?.window ?: return@AsyncFunction false
      disarm()
      val callback = ScanKeysCallback(target.callback) { action -> sendEvent("onScanKey", mapOf("action" to action)) }
      target.callback = callback
      armed = callback
      window = target
      true
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("disarm") {
      disarm()
      true
    }.runOnQueue(Queues.MAIN)
    OnActivityEntersBackground { appContext.currentActivity?.runOnUiThread { disarm() } }
    OnDestroy { armed?.active = false }
  }

  private fun disarm() {
    val callback = armed ?: return
    callback.active = false
    // Unwrap only when nothing was put in front of us since; otherwise the inactive wrapper just passes events on.
    window?.let { if (it.callback === callback) it.callback = callback.base }
    armed = null
    window = null
  }
}
