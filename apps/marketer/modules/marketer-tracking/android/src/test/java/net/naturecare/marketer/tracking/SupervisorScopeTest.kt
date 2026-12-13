package net.naturecare.marketer.tracking

import android.content.Context
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [31], packageName = "net.naturecare.supervisor")
class SupervisorScopeTest {
  @Test fun onlyThisPackageAndBindingMayOpenPersonalOrders() {
    val context: Context = RuntimeEnvironment.getApplication()
    val store = TrackingStore(context)
    store.bind("owner", "current")
    assertTrue(store.accepts("supervisor", "current"))
    assertFalse(store.accepts("marketer", "current"))
    assertFalse(store.accepts("supervisor", "old"))
    val intent = shadowOf(TrackingPresentation.launch(context, "sale")).savedIntent
    assertEquals("net.naturecare.supervisor", intent.component?.packageName)
    assertEquals("naturecare-supervisor", intent.data?.scheme)
    assertEquals("current", intent.data?.getQueryParameter("binding"))
    store.clear()
    assertFalse(store.accepts("supervisor", "current"))
  }
}
