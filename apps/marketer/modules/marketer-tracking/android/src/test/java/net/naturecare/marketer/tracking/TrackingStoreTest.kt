package net.naturecare.marketer.tracking

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class TrackingStoreTest {
  private lateinit var context: Context
  private lateinit var store: TrackingStore
  private val id = "00112233-4455-4677-8899-aabbccddeeff"
  private fun row(revision: Long, status: String = "in_delivery") = TrackingOrder(id,42,status,revision,System.currentTimeMillis(),true,2500.0,status=="delivered")
  @Before fun setup() { context=RuntimeEnvironment.getApplication();store=TrackingStore(context);store.clear();store.bind("owner-a","binding-a") }
  @Test fun rejectsOldBindingAndOutOfOrderDelivery() {
    assertFalse(store.accept("marketer","old",row(1)))
    assertTrue(store.accept("marketer","binding-a",row(2,"delivered")))
    assertFalse(store.accept("marketer","binding-a",row(1)))
    assertFalse(store.accept("marketer","binding-a",row(2,"delivered")))
    assertEquals("delivered",store.rows().first().status)
  }
  @Test fun logoutClearsStateAndPreventsLatePush() {
    store.accept("marketer","binding-a",row(1));store.clear()
    assertTrue(store.rows().isEmpty());assertFalse(store.accept("marketer","binding-a",row(2)))
    store.bind("owner-b","binding-b");assertFalse(store.accept("marketer","binding-a",row(3)))
  }
  @Test fun dismissedOngoingOrderIsNeverResurrected() {
    store.accept("marketer","binding-a",row(1));store.mute(id,"binding-a")
    store.accept("marketer","binding-a",row(2));assertTrue(store.muted(id))
    val manager=context.getSystemService(NotificationManager::class.java)
    assertTrue(manager.activeNotifications.isEmpty())
  }
  @Test fun privatePublicVersionNeverContainsProfitAndTerminalIsNotOngoing() {
    store.accept("marketer","binding-a",row(2,"delivered"))
    val notification=context.getSystemService(NotificationManager::class.java).activeNotifications.single().notification
    assertEquals(0,notification.flags and Notification.FLAG_ONGOING_EVENT)
    assertFalse(notification.publicVersion.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains("2500"))
    assertFalse(store.showProfit())
  }
  @Test fun authoritativeRemovalRejectsAQueuedPush() {
    store.accept("marketer","binding-a",row(1));store.sync("marketer","binding-a",emptyList())
    assertTrue(store.rows().isEmpty());assertFalse(store.accept("marketer","binding-a",row(2)))
  }
}
