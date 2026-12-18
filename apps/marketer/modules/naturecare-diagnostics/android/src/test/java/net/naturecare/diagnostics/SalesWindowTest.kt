package net.naturecare.diagnostics

import android.os.Bundle
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30], manifest = Config.NONE)
class SalesWindowTest {
  @Test fun smallStateIsUntouched() {
    val state = Bundle().apply { putString("route", "cart") }
    assertNull(StateBudget.trim(state))
    assertEquals("cart", state.getString("route"))
  }

  @Test fun largeStateDoesNotWipeUnrelatedDataOrExposeKeys() {
    val state = Bundle().apply {
      putString("route", "cart")
      putBundle("android:viewHierarchyState", Bundle().apply { putByteArray("private", ByteArray(1200000)) })
    }
    assertEquals("window.state.view.over1m", StateBudget.trim(state))
    assertEquals("cart", state.getString("route"))
    assertTrue(StateBudget.size(state) <= StateBudget.LIMIT)
    assertNull(StateBudget.trim(state))
  }

  @Test fun manyEntriesAlsoFit() {
    val state = Bundle().apply {
      putInt("small", 19)
      repeat(12) { putByteArray("private-$it", ByteArray(50000)) }
    }
    assertEquals("window.state.other.over512k", StateBudget.trim(state))
    assertTrue(StateBudget.size(state) <= StateBudget.LIMIT)
    assertEquals(19, state.getInt("small"))
  }
}
