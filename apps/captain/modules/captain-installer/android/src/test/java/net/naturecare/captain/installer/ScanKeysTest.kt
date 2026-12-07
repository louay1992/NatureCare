package net.naturecare.captain.installer

import android.view.KeyEvent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ScanKeysTest {
  @Test fun aVolumeKeyPressIsTheScanTriggerAndItsRepeatsAreSwallowed() {
    for (key in listOf(KeyEvent.KEYCODE_VOLUME_DOWN, KeyEvent.KEYCODE_VOLUME_UP)) {
      assertEquals("down", ScanKeys.action(key, KeyEvent.ACTION_DOWN, 0))
      assertEquals("repeat", ScanKeys.action(key, KeyEvent.ACTION_DOWN, 3))
      assertEquals("up", ScanKeys.action(key, KeyEvent.ACTION_UP, 0))
    }
  }

  @Test fun everyOtherKeyIsLeftToTheApp() {
    assertNull(ScanKeys.action(KeyEvent.KEYCODE_BACK, KeyEvent.ACTION_DOWN, 0))
    assertNull(ScanKeys.action(KeyEvent.KEYCODE_ENTER, KeyEvent.ACTION_UP, 0))
    assertNull(ScanKeys.action(KeyEvent.KEYCODE_VOLUME_MUTE, KeyEvent.ACTION_DOWN, 0))
  }
}
