package net.naturecare.captain.installer

import android.app.Activity
import android.graphics.Color
import android.os.Build
import android.view.Window
import androidx.core.view.WindowCompat
import com.facebook.react.interfaces.ExtraWindowEventListener
import java.util.Collections
import java.util.WeakHashMap

/** Android draws the clock over the head of a page and its own keys over its foot, in every window of the app. The page in front says whether
 * they stand on white paper, where their marks are dark, or on a leaf and in the night, where they are light (usePhoneBars in the kit). */
class PhoneBars : ExtraWindowEventListener {
  private val windows = Collections.newSetFromMap(WeakHashMap<Window, Boolean>())
  private var top = false
  private var foot = false

  fun draw(activity: Activity?, top: Boolean, foot: Boolean) {
    this.top = top
    this.foot = foot
    again(activity)
    windows.forEach(::mark)
  }
  /** Another window of the app stands in front now: it is told what the page last said. */
  fun again(activity: Activity?) { activity?.window?.let(::mark) }

  override fun onExtraWindowCreate(window: Window) {
    windows.add(window)
    mark(window)
  }
  override fun onExtraWindowDestroy(window: Window) { windows.remove(window) }

  @Suppress("DEPRECATION")
  private fun mark(window: Window) {
    // Before Android 8 the keys are always light, and React Native gives them a dark ground of their own.
    if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
    else if (Build.VERSION.SDK_INT >= 26) window.navigationBarColor = Color.TRANSPARENT
    WindowCompat.getInsetsController(window, window.decorView).run {
      isAppearanceLightStatusBars = top
      isAppearanceLightNavigationBars = foot
    }
  }
}
