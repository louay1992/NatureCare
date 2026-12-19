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
import org.robolectric.Robolectric
import com.google.firebase.messaging.RemoteMessage
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [24, 30])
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
    assertFalse(notification.publicVersion.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains("ربح"))
    assertFalse(notification.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains("ربح"))
    assertFalse(store.showProfit())
  }
  @Test fun notificationUsesTheSelectedThemeAndKeepsOptedInNoteOutOfPublicVersion() {
    store.configure(true,false,true,"""{"from":"#00495F","to":"#00698C","ink":"#FFFFFF","muted":"#D9EDF4"}""",true)
    store.accept("marketer","binding-a",row(3,"other").copy(note="يرجى تحديد موعد جديد"))
    val notification=context.getSystemService(NotificationManager::class.java).activeNotifications.single().notification
    assertEquals(android.graphics.Color.parseColor("#00698C"),notification.color)
    assertNotNull(notification.getLargeIcon())
    assertTrue(notification.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains("يرجى تحديد"))
    assertFalse(notification.publicVersion.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains("يرجى تحديد"))
  }
  @Test fun authoritativeRemovalRejectsAQueuedPush() {
    store.accept("marketer","binding-a",row(1));store.sync("marketer","binding-a",emptyList())
    assertTrue(store.rows().isEmpty());assertFalse(store.accept("marketer","binding-a",row(2)))
  }
  @Test fun nativeFcmWorksAcrossServiceRestartsWithoutReact() {
    fun send(service: MarketerPushService, order: TrackingOrder) = service.onMessageReceived(RemoteMessage.Builder("test")
      .setData(mapOf("app_scope" to "marketer", "binding_id" to "binding-a", "kind" to "order_tracking", "tracking" to order.json().toString())).build())
    val first=Robolectric.buildService(MarketerPushService::class.java).create()
    send(first.get(),row(1));first.destroy()
    val second=Robolectric.buildService(MarketerPushService::class.java).create()
    send(second.get(),row(2,"delivered"));send(second.get(),row(1))
    assertEquals("delivered",store.rows().single().status)
    second.destroy()
  }
  @Test fun staleFeedCannotEraseANewerNativeUpdate() {
    val future = row(8).copy(updatedAt=System.currentTimeMillis()+100)
    store.accept("marketer","binding-a",future)
    store.sync("marketer","binding-a",emptyList(),System.currentTimeMillis()-1000)
    assertEquals(8L,store.rows().single().revision)
  }
  @Test fun ordinaryPushStaysQuietInForegroundAndStillNotifiesInBackground() {
    val data=mapOf("tag" to "pickup:1", "title" to "طلب قبض", "body" to "تم التسليم", "url" to "wallet")
    val manager=context.getSystemService(NotificationManager::class.java)
    TrackingPresentation.generic(context,data,true)
    assertTrue(manager.activeNotifications.isEmpty())
    TrackingPresentation.generic(context,data,false)
    assertEquals(1,manager.activeNotifications.size)
    assertEquals(Notification.VISIBILITY_PRIVATE,manager.activeNotifications.single().notification.visibility)
  }

  @Test fun disablingOnlyTheLiveCardKeepsOrdinaryOrderNotificationsAndRejectsLateMessagesAfterLogout() {
    store.configure(false,false)
    val service=Robolectric.buildService(MarketerPushService::class.java).create()
    fun send(revision: Long) = service.get().onMessageReceived(RemoteMessage.Builder("test").setData(mapOf(
      "app_scope" to "marketer","binding_id" to "binding-a","kind" to "order_tracking",
      "tracking" to row(revision).json().toString(),"title" to "طلبك رقم 42","body" to "قيد التوصيل",
      "tag" to "order:42","url" to "https://naturecare-operations.netlify.app/marketer?order=$id")).build())
    send(1)
    val manager=context.getSystemService(NotificationManager::class.java)
    assertEquals(1,manager.activeNotifications.size)
    assertEquals("nc-generic:order:42",manager.activeNotifications.single().tag)
    assertEquals(0,manager.activeNotifications.single().notification.flags and Notification.FLAG_ONGOING_EVENT)
    store.clear()
    send(2)
    assertTrue(manager.activeNotifications.isEmpty())
    service.destroy()
  }

  @Test fun accessRevokedSignalIsSilentAndChangesNothing() {
    // The silent signal of 20261219190000_marketer_access_revoked_push.sql: no notification in the background, no
    // tracking row touched, and a signal for another binding is ignored like any other message.
    store.accept("marketer","binding-a",row(1,"assigned"))
    val manager=context.getSystemService(NotificationManager::class.java)
    manager.cancelAll()
    val service=Robolectric.buildService(MarketerPushService::class.java).create()
    fun send(binding: String) = service.get().onMessageReceived(RemoteMessage.Builder("test").setData(mapOf(
      "app_scope" to "marketer","binding_id" to binding,"kind" to "access_revoked")).build())
    send("binding-a"); send("old")
    assertTrue(manager.activeNotifications.isEmpty())
    assertEquals(1L,store.rows().single().revision)
    service.destroy()
  }

}
