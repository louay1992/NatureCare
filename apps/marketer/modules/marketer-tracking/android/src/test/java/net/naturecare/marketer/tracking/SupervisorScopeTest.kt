package net.naturecare.marketer.tracking

import android.content.Context
import android.content.ContextWrapper
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [31])
class SupervisorScopeTest {
  @Test fun onlyThisPackageAndBindingMayOpenPersonalOrders() {
    // This is a library test. Its merged Gradle manifest keeps the module's
    // package even when @Config specifies a different application package.
    // Override only Android's installed identity and use real storage/intents.
    val app: Context = RuntimeEnvironment.getApplication()
    val context = object : ContextWrapper(app) {
      override fun getPackageName(): String = "net.naturecare.supervisor"
    }
    val store = TrackingStore(context)
    assertEquals("supervisor", store.scope)
    store.bind("owner", "current")
    assertEquals("current", store.binding())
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
