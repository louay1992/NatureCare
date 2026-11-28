package net.naturecare.captain.installer

import android.content.Context
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CaptainPushStoreTest {
  private lateinit var context: Context
  private lateinit var store: CaptainPushStore
  @Before fun prepare() {
    context = RuntimeEnvironment.getApplication()
    context.getSharedPreferences("native-push-v1", Context.MODE_PRIVATE).edit().clear()
      .putString("installation_id", "existing-installation").putString("secret", "a".repeat(64))
      .putString("account_id", "existing-owner").putString("binding_id", "existing-binding")
      .putString("token", "existing-token").commit()
    store = CaptainPushStore(context) { }
  }
  @Test fun keepsTheOriginalInstallationAndBinding() {
    assertEquals("existing-installation", store.state()["id"])
    assertEquals("existing-owner", store.state()["owner"])
    assertTrue(store.accepts("captain", "existing-binding"))
    assertFalse(store.accepts("admin", "existing-binding"))
    assertFalse(store.accepts("captain", "queued-old-binding"))
  }
  @Test fun logoutTombstoneRejectsQueuedMessagesAndLateBinding() {
    // Seed the exact state written by the old host after offline logout.
    context.getSharedPreferences("native-push-v1", Context.MODE_PRIVATE).edit()
      .putBoolean("pending_unbind", true).putLong("generation", 2).commit()
    assertFalse(store.accepts("captain", "existing-binding"))
    assertThrows(IllegalArgumentException::class.java) {
      store.bind("existing-installation", "a".repeat(64), "new-token", "old-owner", "late-binding", 1)
    }
    assertEquals("existing-binding", store.state()["binding"])
  }
  @Test fun matchingGenerationCanReplaceBindingWithoutDiscardingIdentity() {
    store.bind("existing-installation", "a".repeat(64), "new-token", "current-owner", "new-binding", 0)
    assertFalse(store.accepts("captain", "existing-binding"))
    assertTrue(store.accepts("captain", "new-binding"))
    assertEquals("existing-installation", store.state()["id"])
  }
}
