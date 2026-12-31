package net.naturecare.captain.installer

import android.app.Activity
import android.app.Dialog
import android.view.Window
import androidx.core.view.WindowCompat
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The clock and the phone's own keys stand over the app's pages: they are dark on white paper, light on a leaf, in the page and in every window over it. */
@RunWith(RobolectricTestRunner::class)
class PhoneBarsTest {
  private val activity: Activity = Robolectric.buildActivity(Activity::class.java).setup().get()
  private val bars = PhoneBars()
  private fun marks(window: Window) = WindowCompat.getInsetsController(window, window.decorView).run { isAppearanceLightStatusBars to isAppearanceLightNavigationBars }

  @Test @Config(sdk = [30, 35]) fun `the head and the foot of a page are told apart`() {
    bars.draw(activity, top = false, foot = true)
    assertEquals(false to true, marks(activity.window))
    bars.draw(activity, top = true, foot = false)
    assertEquals(true to false, marks(activity.window))
  }

  @Test @Config(sdk = [30, 35]) fun `a window over the page starts as the page stands, and follows it until it is gone`() {
    bars.draw(activity, top = true, foot = true)
    val over = Dialog(activity).apply { show() }.window!!
    bars.onExtraWindowCreate(over)
    assertEquals(true to true, marks(over))
    bars.draw(activity, top = false, foot = true)
    assertEquals(false to true, marks(over))
    bars.onExtraWindowDestroy(over)
    bars.draw(activity, top = true, foot = false)
    assertEquals(false to true, marks(over))
    assertEquals(true to false, marks(activity.window))
  }

  @Test @Config(sdk = [30, 35]) fun `no veil of the phone's own lies between the page and its keys`() {
    bars.draw(activity, top = true, foot = true)
    assertEquals(false, activity.window.isNavigationBarContrastEnforced)
  }

  @Test @Config(sdk = [30]) fun `a page that is not there yet is told when it comes`() {
    bars.draw(null, top = true, foot = true)
    bars.again(activity)
    assertEquals(true to true, marks(activity.window))
  }
}
