package net.naturecare.captain.installer

import android.app.UiModeManager
import android.content.Context
import org.robolectric.RuntimeEnvironment
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** The first window of a start is drawn by the phone before the app: it follows the theme the captain chose, not the phone's own. */
@RunWith(RobolectricTestRunner::class)
class StartThemeTest {
  private val context: Context get() = RuntimeEnvironment.getApplication()
  private fun kept() = shadowOf(context.getSystemService(UiModeManager::class.java)).applicationNightMode

  @Test @Config(sdk = [35]) fun `the night theme starts in the dark, and every other one on white paper`() {
    StartTheme.keep(context, true)
    assertEquals(UiModeManager.MODE_NIGHT_YES, kept())
    StartTheme.keep(context, false)
    assertEquals(UiModeManager.MODE_NIGHT_NO, kept())
  }

  @Test @Config(sdk = [30]) fun `an older phone is left as it is`() = StartTheme.keep(context, true)
}
