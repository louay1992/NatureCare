package net.naturecare.captain.installer.ring

import android.Manifest
import android.app.AlarmManager
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Bundle
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import com.google.firebase.messaging.RemoteMessage
import net.naturecare.captain.installer.CaptainPushService
import net.naturecare.captain.installer.CaptainPushStore
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ServiceController
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.shadows.ShadowPowerManager
import org.robolectric.shadows.ShadowService
import java.time.Duration
import java.util.concurrent.Executor

/** Android ends the whole app when a service that was asked for in the background goes before it has shown a card. Robolectric lets it go. */
@Implements(Service::class)
class ServiceShadow : ShadowService() {
  private var stood = false
  @Implementation(minSdk = 29) override fun startForeground(id: Int, notice: Notification, type: Int) { stood = true; super.startForeground(id, notice, type) }
  @Implementation override fun stopSelf() { if (!stood) ends = true; super.stopSelf() }
  companion object { var ends = false }
}

/** The whole way of an offer through the phone: the message, the service, the notice with its two buttons, his answer and what stays after it. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], shadows = [ServiceShadow::class])
class RingerTest {
  private val app: Application = RuntimeEnvironment.getApplication()
  private val minute = RingDesk.MINUTE
  private val order = "00000000-0000-4000-8000-0000000000aa"
  private val other = "00000000-0000-4000-8000-0000000000bb"
  private val notices = shadowOf(app.getSystemService(NotificationManager::class.java))
  private var state = "open"
  private var reply: (JSONObject) -> Pair<Int, String>? = { r ->
    val said = mapOf("offer_accept" to "accepted", "offer_decline" to "declined")[r.getString("action")] ?: state
    200 to """{"ok":true,"state":"$said","number":"3055","start":${wall() + 6 * minute}${if (said == "declined") ""","next":"captain"""" else ""}}""" }
  private val stub = StubServer { reply(it) }
  private lateinit var ringer: Ringer
  private var service: ServiceController<RingService>? = null

  private fun wall() = System.currentTimeMillis()
  @Before fun prepare() {
    shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
    ComponentName(app, "net.naturecare.captain.MainActivity").let { main -> // the app around this module
      shadowOf(app.packageManager).addActivityIfNotPresent(main)
      shadowOf(app.packageManager).addIntentFilterForActivity(main, IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) })
    }
    app.getSharedPreferences("native-push-v1", Context.MODE_PRIVATE).edit().clear().putString("installation_id", "phone").putString("secret", "a".repeat(64))
      .putString("account_id", "owner").putString("binding_id", "binding").putString("token", "token").commit()
    RingNotices.last = -minute; ServiceShadow.ends = false
    ringer = again()
  }
  @After fun close() { ringer.clear(); stub.close(); assertFalse("the phone ended the app", ServiceShadow.ends) }
  /** A new process of the app: what is known is what was kept. */
  private fun again() = Ringer(app, RingServer(stub.url, "key", 300, 300), Executor { it.run() }).also { Ringer.shared = it; service = null }
  private fun message(id: String = order, left: Long = 5 * minute, area: String = "المزة") = mapOf("kind" to "express_ring", "order_id" to id,
    "now" to "${wall()}", "until" to "${wall() + left}", "start" to "${wall() + left + minute}", "number" to "3055", "area" to area,
    "base" to "15000", "fee" to "30000", "factor" to "2", "near" to "4", "active" to "6", "binding_id" to "binding", "app_scope" to "captain")
  /** The system starts the service that was asked for. */
  private fun serve() {
    val asked = shadowOf(app).nextStartedService ?: return
    assertEquals(RingService::class.java.name, asked.component!!.className)
    service = (service ?: Robolectric.buildService(RingService::class.java, asked).create()).also { it.startCommand(0, 1) }
  }
  private fun arrives(data: Map<String, String> = message()) { ringer.hear(data); serve() }
  private fun pass(ms: Long) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms))
  private val card: Notification? get() = notices.allNotifications.find { it.channelId.startsWith("express_ring") }
  private val left: List<String> get() = notices.allNotifications.filter { it.channelId == CaptainPushService.CHANNEL }.map { "${it.title} / ${it.text}" }
  private val Notification.title get() = extras.getCharSequence(Notification.EXTRA_TITLE).toString()
  private val Notification.text get() = extras.getCharSequence(Notification.EXTRA_TEXT).toString()
  private val Notification.buttons get() = actions.orEmpty().map { it.title.toString() }
  private fun touch(button: String) {
    pass(RingDesk.SETTLES) // he looks before he touches
    val intent = shadowOf(card!!.actions.first { it.title.toString() == button }.actionIntent)
    assertTrue(intent.isBroadcast && intent.isImmutable)
    RingReceiver().onReceive(app, intent.savedIntent); serve()
  }
  private val front get() = ringer.desk.front
  private val rings get() = ringer.sound.voice.sounds
  private val awake get() = ShadowPowerManager.getLatestWakeLock()?.isHeld == true

  @Test fun anOfferRingsFromTheClosedAppWithItsTwoButtons() {
    arrives()
    assertTrue(rings && ringer.sound.voice.shakes && awake)
    assertEquals("it begins gently", RingSound.strength(0), ringer.sound.level, 0.03f)
    card!!.run {
      assertEquals("طلب سريع في المزة" to "بضعف أجرتك المعتادة", title to text)
      assertEquals(listOf("أقبل الطلب", "أعتذر عنه"), buttons)
      assertEquals("the page over the lock", RingActivity::class.java.name, shadowOf(fullScreenIntent).savedIntent.component!!.className)
      assertEquals(Notification.CATEGORY_ALARM, category)
      assertTrue(flags and Notification.FLAG_ONGOING_EVENT != 0 && flags and Notification.FLAG_AUTO_CANCEL == 0)
      assertTrue("counts down to the end of his time", extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN) && `when` in wall() + 5 * minute - 2000..wall() + 5 * minute)
      assertTrue("shown at once and not after ten seconds", Notification::class.java.getDeclaredField("mFgsDeferBehavior").apply { isAccessible = true }.getInt(this) == Notification.FOREGROUND_SERVICE_IMMEDIATE)
    }
    val channel = app.getSystemService(NotificationManager::class.java).getNotificationChannel(card!!.channelId)
    assertEquals(NotificationManager.IMPORTANCE_HIGH, channel.importance)
    assertNull("the service makes the sound, once", channel.sound); assertFalse(channel.shouldVibrate())
    assertTrue(shadowOf(service!!.get()).isLastForegroundNotificationAttached)
    assertEquals("the server knows that it rang", "offer_ring", stub.asked.single().getString("action"))
  }
  @Test fun nothingOfTheCustomerOrTheMoneyIsOnALockedPhone() {
    arrives()
    val all = card!!.run { extras.keySet().joinToString { "${extras.get(it)}" } + title + text + tickerText }
    assertFalse(all.contains("30,000") || all.contains("15,000") || all.contains("3055"))
    CaptainPushService.setHideAmounts(app, false)
    ringer.ask(front!!.key, Answer.DECLINE); ringer.ask(front!!.key, null)
    assertEquals("أجرتك 30,000 ل.س، بدل 15,000", card!!.text)
    assertEquals("and a lock that hides private words still hides them", "بضعف أجرتك المعتادة", card!!.publicVersion.text)
  }
  @Test fun itRingsAFullMinuteAndThenWaitsQuietlyWithBothButtons() {
    arrives()
    for (second in 1..59) { pass(1000); assertTrue("second $second", rings && awake) }
    pass(1100)
    assertFalse(rings || ringer.sound.voice.shakes || awake)
    card!!.run { assertNull("a card, not a page", fullScreenIntent); assertEquals(listOf("أقبل الطلب", "أعتذر عنه"), buttons) }
    val alarm = shadowOf(app.getSystemService(AlarmManager::class.java)).nextScheduledAlarm!!
    assertEquals("a sleeping phone is woken for its end", SystemClock.elapsedRealtime() + 4 * minute, alarm.triggerAtTime.toDouble(), 3000.0)
    SystemClock.sleep(4 * minute); RingReceiver().onReceive(app, shadowOf(alarm.operation).savedIntent)
    assertEquals(listOf("فاتك طلب سريع في المزة / رنّ هاتفك دقيقة كاملة، ثم انتهى وقت قبوله"), left)
    pass(Stage.OVER.lingers); assertNull(card)
    assertTrue(shadowOf(service!!.get()).isStoppedBySelf)
  }
  private fun assertEquals(why: String, expected: Long, actual: Double, delta: Double) = assertEquals(why, expected.toDouble(), actual, delta)

  @Test fun heDeclinesInTwoTouchesAndItRingsUntilTheSecond() {
    arrives(); touch("أعتذر عنه")
    assertEquals("تعتذر عن هذا الطلب؟", card!!.title); assertTrue(rings)
    touch("رجوع"); assertEquals(listOf("أقبل الطلب", "أعتذر عنه"), card!!.buttons); assertTrue(rings)
    touch("أعتذر عنه"); touch("نعم، أعتذر")
    assertFalse(rings)
    pass(300); assertEquals("اعتذرت عنه" to "انتقل الآن إلى كابتن آخر، وجولتك كما هي.", card!!.run { title to text })
    assertEquals(listOf("offer_ring", "offer_decline"), stub.asked.map { it.getString("action") })
    pass(Stage.LEFT.lingers); assertNull(card); assertTrue("a declined offer leaves nothing behind", left.isEmpty())
  }
  @Test fun heAcceptsWithOneTouchWithoutOpeningTheApp() {
    arrives(); touch("أقبل الطلب"); pass(300)
    assertEquals(Stage.TAKEN, front!!.stage)
    assertEquals(listOf("افتح الطلب", "لاحقاً"), card!!.buttons)
    val open = shadowOf(card!!.actions[0].actionIntent); assertTrue(open.isActivity)
    assertTrue("the card says it already", left.isEmpty())
    pass(Stage.TAKEN.lingers); assertNull(card)
    assertTrue("and the notice of his order takes its place", left.single().startsWith("الطلب 3055 معك / انطلق به قبل "))
  }
  @Test fun theNoticeOfHisOrderComesWhenTheCardGoes() {
    arrives(); arrives(message(other)); touch("أقبل الطلب"); pass(300); assertTrue(left.isEmpty())
    pass(RingDesk.RESULT); assertEquals("the next one has the card", other, front!!.offer.order); assertEquals(1, left.size)
    touch("أقبل الطلب"); pass(300); touch("لاحقاً"); assertEquals(2, left.size)
  }
  @Test fun theOrderThatHeOpensNeedsNoNotice() {
    arrives(); touch("أقبل الطلب"); pass(300)
    ringer.opened(front!!.key); pass(10_000); assertNull(card); assertTrue(left.isEmpty())
  }
  @Test fun aPhoneThatMayNotAnswerLeadsToTheApp() {
    arrives(); reply = { 403 to """{"state":"refused"}""" }
    touch("أقبل الطلب"); pass(300); assertEquals(Stage.REFUSED, front!!.stage)
    assertEquals(listOf("افتح التطبيق"), card!!.buttons); assertTrue(shadowOf(card!!.actions[0].actionIntent).isActivity)
  }
  @Test fun theSoundEndsWithHisTouchBeforeTheServerSpeaks() {
    var heard: Boolean? = null
    arrives(); reply = { heard = rings; 200 to """{"ok":true,"state":"accepted"}""" }
    pass(1000); ringer.answer(front!!.key, Answer.ACCEPT); pass(10)
    assertEquals(false, heard)
  }
  @Test fun anAnswerWithoutAReplyIsSaidAgainQuietlyAndThenAsUnknown() {
    arrives(); reply = { null }
    touch("أقبل الطلب"); pass(5000)
    assertEquals("طلب سريع في المزة / يصل قبولك…", card!!.run { "$title / $text" }); assertTrue(card!!.buttons.isEmpty())
    pass(9000)
    assertEquals(Stage.UNKNOWN, front!!.stage); assertEquals(listOf("تحقّق من النتيجة"), card!!.buttons)
    reply = { 200 to """{"ok":true,"state":"accepted"}""" }
    val before = stub.asked.size
    ringer.check(front!!.key); assertEquals("نتحقق الآن…", card!!.text); assertTrue(card!!.buttons.isEmpty())
    pass(300)
    assertEquals("asked, not said again", "offer_ring", stub.asked[before].getString("action"))
    assertEquals(Stage.TAKEN, front!!.stage)
  }
  @Test fun aPhoneWithoutANetworkSaysSoSoonAndKeepsHisButton() {
    arrives(); stub.close()
    touch("أقبل الطلب"); pass(7500)
    assertEquals(Stage.OFFLINE to "لا يوجد اتصال", front!!.stage to card!!.title)
    assertEquals(listOf("أقبل الطلب", "أعتذر عنه"), card!!.buttons)
  }
  @Test fun theEndFromElsewhereStopsItAtOnce() {
    arrives()
    val until = front!!.offer.until
    ringer.hear(mapOf("kind" to "express_ring_end", "order_id" to order, "until" to "$until", "why" to "withdrawn", "binding_id" to "binding", "app_scope" to "captain"))
    assertFalse(rings); assertEquals("سُحب هذا الطلب", card!!.title); assertTrue(card!!.buttons.isEmpty())
    assertEquals(listOf("سُحب الطلب السريع في المزة / لم يعد متاحاً، ولا شيء عليك"), left)
  }
  @Test fun theServerSaysAtOnceWhenTheOfferIsNoLongerHis() {
    state = "over"; arrives(); pass(100)
    assertFalse(rings); assertEquals(Stage.OVER, front!!.stage)
    assertEquals(listOf("فاتك طلب سريع في المزة / انتهى وقت قبوله قبل أن يرن"), left)
  }
  @Test fun theSecondOfferRingsAsANewNoticeAfterTheFirst() {
    arrives(); val first = notices.activeNotifications.first { it.notification.channelId.startsWith("express_ring") }.id
    arrives(message(other, area = "كفرسوسة")); assertEquals("طلب سريع في المزة", card!!.title)
    touch("أعتذر عنه"); touch("نعم، أعتذر"); pass(300); pass(RingDesk.RESULT)
    assertEquals("طلب سريع في كفرسوسة", card!!.title); assertTrue(rings)
    // The phone shows a page or a card only for a notice that is new to it.
    assertNotEquals(first, notices.activeNotifications.single { it.notification.channelId.startsWith("express_ring") }.id)
    assertNotNull(card!!.fullScreenIntent)
  }
  @Test fun insideTheAppThePhonesOwnCardStaysBackUntilHeLeaves() {
    ringer.inside = true; arrives()
    assertTrue(rings); assertNull(card!!.fullScreenIntent)
    assertEquals("silent", Notification.GROUP_ALERT_SUMMARY, card!!.groupAlertBehavior)
    ringer.inside = false
    assertNotNull(card!!.fullScreenIntent); assertEquals(0, card!!.flags and Notification.FLAG_ONLY_ALERT_ONCE)
    assertNotEquals(Notification.GROUP_ALERT_SUMMARY, card!!.groupAlertBehavior)
  }
  @Test fun whatEndsBeforeHisEyesInTheAppLeavesNoNotice() {
    ringer.inside = true; arrives()
    pass(1000); ringer.answer(front!!.key, Answer.ACCEPT); pass(300)
    assertEquals(Stage.TAKEN, front!!.stage); assertTrue(left.isEmpty())
    pass(Stage.TAKEN.lingers); assertTrue(left.isEmpty())
  }
  /** Found by an independent reader (30 December 2026): he accepted on the page of the order, the reply was lost, and the phone rang on for an order that was his. */
  @Test fun whenAPageOfTheAppLosesTheReplyThePhoneAsksHowItEnded() {
    ringer.inside = true; arrives(); pass(1000)
    ringer.carry(order); assertFalse("silent with his touch", rings)
    state = "accepted"; ringer.carry(null); pass(100)
    assertEquals(Stage.TAKEN, front!!.stage); assertFalse(rings)
  }
  @Test fun aPageThatNeverSaysHowItEndedIsAskedForToo() {
    ringer.inside = true; arrives(); pass(minute + 1000); assertEquals(Stage.WAITS, front!!.stage)
    ringer.carry(order); state = "declined"
    pass(14_000); assertEquals("as long as such an answer may take", Stage.WAITS, front!!.stage)
    pass(1100); assertEquals("a quiet offer is asked about as well", Stage.LEFT, front!!.stage)
  }
  @Test fun anAnswerThatTheServerRefusedOnAPageLeavesTheOfferRinging() {
    ringer.inside = true; arrives(); pass(1000)
    ringer.carry(order); ringer.carry(null); pass(100)
    assertEquals(Stage.RINGS, front!!.stage); assertTrue(rings)
  }
  @Test fun aPhoneThatMayShowNothingDoesNotRing() {
    notices.setNotificationsEnabled(false); arrives()
    assertNull(front); assertFalse(rings); assertTrue("and does not say that it did", stub.asked.isEmpty())
    ringer.inside = true; arrives(message(other)); assertTrue("before his eyes in the app it can", rings)
  }
  @Test fun withTheRingSwitchedOffInThePhoneTheOrdinaryNoticeRemains() {
    arrives(); ringer.clear()
    val manager = app.getSystemService(NotificationManager::class.java)
    manager.getNotificationChannel(RingNotices.CHANNEL).importance = NotificationManager.IMPORTANCE_NONE
    ringer.hear(message(other))
    assertFalse(rings); assertEquals("a notice that stands still names a moment", "طلب سريع في المزة / اقبله قبل ${(wall() + 5 * minute).let { "${RingWords.clock(it)} ${RingWords.part(it)}" }}. افتح التطبيق لتجيب", left.single())
  }
  @Test fun whenTheServiceMayNotStartTheNoticeItselfRings() {
    ringer.starter = { throw IllegalStateException("not allowed from the background") }
    ringer.hear(message())
    card!!.run {
      assertEquals(RingNotices.LOUD, channelId); assertTrue(flags and Notification.FLAG_INSISTENT != 0)
      assertNotNull(fullScreenIntent); assertEquals(listOf("أقبل الطلب", "أعتذر عنه"), buttons)
      assertTrue("the phone itself ends it with its minute", timeoutAfter in minute - 1000..minute)
    }
    val channel = app.getSystemService(NotificationManager::class.java).getNotificationChannel(RingNotices.LOUD)
    assertTrue(channel.sound.toString().endsWith("nc_ring_bloom")); assertTrue(channel.shouldVibrate())
    assertEquals(android.media.AudioAttributes.USAGE_ALARM, channel.audioAttributes.usage)
    pass(minute + 100); assertEquals("its minute is the same", RingNotices.CHANNEL, card!!.channelId)
    assertEquals(0, card!!.flags and Notification.FLAG_INSISTENT)
  }
  /** Android silences a notice that rings when it is posted again as one that was heard already, or within a second after the last sound of the app. */
  private fun alone(message: Map<String, String> = message()) { ringer.starter = { throw IllegalStateException("not allowed from the background") }; ringer.hear(message) }
  private val Notification.sounds get() = channelId == RingNotices.LOUD && flags and Notification.FLAG_INSISTENT != 0
  private val Notification.heardOnce get() = flags and Notification.FLAG_ONLY_ALERT_ONCE != 0
  @Test fun whatTheServerSaysLeavesTheNoticeThatRingsAsItIs() {
    reply = { 200 to """{"ok":true,"state":"open","now":${wall() + 4000},"number":"3055","start":${wall() + 9 * minute}}""" }
    alone(); val posted = card!!; assertTrue(posted.sounds)
    pass(5000)
    assertEquals("the server was asked, and its clock is known", "offer_ring", stub.asked.first().getString("action"))
    assertSame("posted once, and it rings on", posted, card)
    pass(minute - 5000 + 100); assertEquals(RingNotices.CHANNEL, card!!.channelId)
  }
  @Test fun theQuestionOnTheNoticeThatRingsMakesThePhoneRingAnew() {
    alone(); pass(3000); ringer.ask(front!!.key, Answer.DECLINE)
    card!!.run { assertEquals(listOf("نعم، أعتذر", "رجوع"), buttons); assertTrue(sounds); assertFalse("as a new sound, or it falls silent", heardOnce) }
  }
  @Test fun aNoticeThatRingsIsNotChangedWithinTheSecondInWhichThePhoneWouldMuteIt() {
    alone(); val posted = card!!; pass(700); ringer.ask(front!!.key, Answer.DECLINE)
    assertSame(posted, card)
    pass(1000); card!!.run { assertEquals("تعتذر عن هذا الطلب؟", title); assertTrue(sounds && !heardOnce) }
  }
  @Test fun aNoticeThatComesRightAfterAnotherSoundOfTheAppIsPostedAgainToBeHeard() {
    pass(5000); RingNotices.sounded(); pass(300)
    alone(); val posted = card!!; assertTrue("he sees it at once", posted.sounds)
    pass(1500); assertNotSame(posted, card); assertTrue(card!!.sounds && !card!!.heardOnce)
    val again = card; pass(5000); assertSame("once is enough", again, card)
  }
  @Test fun anOrdinaryNoticeOfTheAppIsSuchASound() {
    pass(5000); assertEquals(0, RingNotices.pause(SystemClock.elapsedRealtime()))
    val message = Bundle().apply { mapOf("app_scope" to "captain", "binding_id" to "binding", "title" to "طلب جديد", "body" to "وصلك طلب", "tag" to "order").forEach(::putString) }
    Robolectric.buildService(CaptainPushService::class.java).create().get().onMessageReceived(RemoteMessage(message))
    assertEquals(listOf("طلب جديد / وصلك طلب"), left); assertTrue(RingNotices.pause(SystemClock.elapsedRealtime()) > 1000)
  }
  @Test fun hisAnswerSilencesThePhonesOwnRingBeforeTheServiceIsThere() {
    alone(); pass(3000)
    var asked = 0; ringer.starter = { asked++ } // on its way
    ringer.answer(front!!.key, Answer.ACCEPT)
    assertEquals(1, asked); assertEquals(RingNotices.CHANNEL, card!!.channelId); assertEquals("يصل قبولك…", card!!.text)
  }
  /** Found by an independent reader (30 December 2026): each touch held up the next one, and a withdrawal too, for nine seconds. */
  @Test fun aTouchIsHeldOpenOnlyAsLongAsNothingElseKeepsTheAppAlive() {
    var ended = 0
    fun answers() { alone(); pass(3000); ended = 0 }
    answers(); ringer.answer(front!!.key, Answer.ACCEPT); assertTrue(ringer.alone); ringer.hold { ended++ }; assertEquals(0, ended)
    pass(100); assertEquals(Stage.TAKEN, front!!.stage); assertEquals("his answer has arrived", 1, ended)
    ringer.clear(); reply = { null }
    answers(); ringer.starter = { app.startForegroundService(Intent(app, RingService::class.java)) }
    ringer.answer(front!!.key, Answer.ACCEPT); ringer.hold { ended++ }; assertEquals(0, ended)
    serve(); assertEquals("the service is there", 1, ended); assertFalse(ringer.alone)
    pass(10_000); assertEquals("once", 1, ended)
  }
  @Test fun aTouchIsNeverHeldSoLongThatThePhoneTakesTheAppForDead() {
    var ended = 0
    reply = { null }; alone(); pass(3000); ringer.answer(front!!.key, Answer.ACCEPT); ringer.hold { ended++ }
    pass(6900); assertEquals(0, ended); pass(200); assertEquals(1, ended)
  }
  @Test fun aPageBeforeHisEyesLetsTheServiceTakeOverTheRing() {
    alone(); pass(3000); assertFalse(rings)
    ringer.starter = { app.startForegroundService(Intent(app, RingService::class.java)) }
    ringer.stands(); serve()
    assertTrue(rings); assertEquals(RingNotices.CHANNEL, card!!.channelId)
    assertEquals("as strong as a ring of three seconds is", RingSound.strength(3000), ringer.sound.level, 0.03f)
    ringer.stands(); assertNull("it is there already", shadowOf(app).nextStartedService)
  }
  @Test fun aPageThatMayNotStartTheServiceEitherLeavesTheNoticeAlone() {
    alone(); pass(3000); val posted = card!!
    ringer.stands(); assertSame(posted, card)
  }
  @Test fun aCaptainWhoWantsASilentPhoneSilentHasNoSoundFromThePhoneEither() {
    val audio = app.getSystemService(android.media.AudioManager::class.java)
    ringer.store.overSilent = false; audio.ringerMode = android.media.AudioManager.RINGER_MODE_SILENT
    alone()
    card!!.run { assertEquals(RingNotices.CHANNEL, channelId); assertNotNull("the screen still lights up", fullScreenIntent); assertEquals(0, flags and Notification.FLAG_INSISTENT) }
    ringer.clear(); audio.ringerMode = android.media.AudioManager.RINGER_MODE_NORMAL
    alone(message(other)); assertTrue(card!!.sounds)
  }
  @Test fun thePhonesOwnRingThatHeSwitchedOffStillLeavesHimTheCard() {
    alone(); pass(3000); ringer.clear()
    app.getSystemService(NotificationManager::class.java).getNotificationChannel(RingNotices.LOUD).importance = NotificationManager.IMPORTANCE_NONE
    ringer.hear(message(other))
    card!!.run { assertEquals(RingNotices.CHANNEL, channelId); assertEquals(listOf("أقبل الطلب", "أعتذر عنه"), buttons); assertNotNull(fullScreenIntent) }
  }
  @Test fun withoutTheServiceThePhoneItselfEndsEveryCardAndWakesUsForTheNext() {
    ringer.starter = { throw IllegalStateException("not allowed from the background") }
    ringer.hear(message()); pass(minute + 100)
    assertTrue("a frozen app could not take the quiet card away", card!!.timeoutAfter in 4 * minute - 2000..4 * minute)
    SystemClock.sleep(4 * minute); RingReceiver().onReceive(app, shadowOf(card!!.deleteIntent).savedIntent)
    assertEquals(listOf("فاتك طلب سريع في المزة / رنّ هاتفك دقيقة كاملة، ثم انتهى وقت قبوله"), left)
    assertEquals("nor the word of its end", Stage.OVER.lingers, card!!.timeoutAfter)
  }
  /** Found by an independent reader (30 December 2026): the service left before it had shown a card, and Android ends the whole app for that. */
  @Test fun aServiceWhoseOfferIsGoneShowsACardBeforeItLeaves() {
    ringer.hear(message()); ringer.hear(mapOf("kind" to "express_ring_end", "order_id" to order, "why" to "withdrawn")); pass(Stage.GONE.lingers + 100)
    assertTrue("nothing is left to ring for", ringer.desk.rings.isEmpty())
    serve(); assertTrue(shadowOf(service!!.get()).isStoppedBySelf); assertNull("and nothing of it stays before his eyes", card)
    service = null; arrives(message(other)); assertTrue("the next offer rings as ever", rings); assertEquals("طلب سريع في المزة", card!!.title)
  }
  @Test fun aCardThatLeftLetsTheServiceTryAgain() {
    var asked = 0
    ringer.starter = { asked++; throw IllegalStateException("not allowed from the background") }
    ringer.hear(message()); assertEquals(1, asked)
    // The phone lets an app start its service for a moment after one of its cards was swept away or has timed out.
    ringer.starter = { asked++ }
    RingReceiver().onReceive(app, shadowOf(card!!.deleteIntent).savedIntent)
    assertEquals(2, asked)
  }
  @Test fun anOfferSurvivesTheEndOfTheProcess() {
    arrives(); pass(20_000); ringer.sound.stop()
    val back = again(); back.wake(); serve()
    assertEquals(Stage.RINGS, back.desk.front!!.stage); assertTrue(back.sound.voice.sounds)
    pass(39_000); assertEquals(Stage.RINGS, back.desk.front!!.stage)
    pass(2_000); assertEquals(Stage.WAITS, back.desk.front!!.stage)
    ringer = back
  }
  /** Found by an independent reader (30 December 2026): the notice that the phone itself rings outlives the process, and the next one did not know it. */
  @Test fun aNewProcessTakesOverTheNoticeThatThePhoneStillRings() {
    fun all() = notices.allNotifications.filter { it.channelId.startsWith("express_ring") }
    alone(); pass(3000); assertTrue(all().single().sounds)
    ringer = again(); ringer.inside = true; assertTrue("it rings until the service is there", all().single().sounds)
    serve(); assertTrue(rings); assertFalse("and not beside it", all().single().sounds)
    ringer.clear(); assertTrue(all().isEmpty())
    alone(message(other)); pass(3000); ringer = again(); ringer.starter = { }
    ringer.inside = true; ringer.answer(front!!.key, Answer.ACCEPT); assertFalse("his answer silences it before the service is there", all().single().sounds)
  }
  @Test fun hisCardComesBackWhenHeSweepsItAway() {
    arrives()
    val swept = shadowOf(card!!.deleteIntent); app.getSystemService(NotificationManager::class.java).cancelAll(); assertNull(card)
    RingReceiver().onReceive(app, swept.savedIntent)
    assertTrue(rings); assertEquals(listOf("أقبل الطلب", "أعتذر عنه"), card!!.buttons)
    assertTrue("without alerting again", card!!.flags and Notification.FLAG_ONLY_ALERT_ONCE != 0)
  }
  /** Found by an independent reader (30 December 2026): the time in which a new card takes no touch was counted from the message, and not from the card. */
  @Test fun aCardThatHasJustComeTakesNoTouch() {
    fun touches() { RingReceiver().onReceive(app, shadowOf(card!!.actions.first { it.title.toString() == "أقبل الطلب" }.actionIntent).savedIntent); pass(1) }
    ringer.hear(message()); pass(2000); assertNull("the phone is slow to start the service", card)
    serve(); pass(RingDesk.SETTLES - 100); touches(); assertEquals("his finger was on another app", Stage.RINGS, front!!.stage)
    pass(2000)
    val swept = shadowOf(card!!.deleteIntent); app.getSystemService(NotificationManager::class.java).cancelAll(); RingReceiver().onReceive(app, swept.savedIntent)
    pass(RingDesk.SETTLES - 100); touches(); assertEquals("swept away, it came back under his finger", Stage.RINGS, front!!.stage)
    ringer.inside = true; pass(2000); ringer.inside = false
    pass(RingDesk.SETTLES - 100); touches(); assertEquals("he left the app for another one", Stage.RINGS, front!!.stage)
    pass(2000); ringer.nudge(); touches(); assertEquals("it showed itself once more", Stage.RINGS, front!!.stage)
    pass(5000); touches(); assertNotEquals("and what stood there for a while takes his answer", Stage.RINGS, front!!.stage)
  }
  /** Found by an independent reader (30 December 2026): the part of the phone that says it was opened is not the system itself, so a receiver that is
   *  closed to other apps never heard it, and the card of a folded page did not come back. */
  @Test fun openingThePhoneShowsTheCardOnceMore() {
    arrives(); assertTrue(card!!.heardOnce)
    val hears = shadowOf(app).registeredReceivers.single { it.intentFilter.hasAction(Intent.ACTION_USER_PRESENT) }
    assertEquals(Context.RECEIVER_EXPORTED, hears.flags and (Context.RECEIVER_EXPORTED or Context.RECEIVER_NOT_EXPORTED))
    app.sendBroadcast(Intent(Intent.ACTION_USER_PRESENT)); pass(1)
    assertFalse(card!!.heardOnce); assertTrue(rings)
  }
  @Test fun signingOutSilencesAndForgetsIt() {
    arrives()
    CaptainPushStore(app) { }.clear(); pass(10)
    assertFalse(rings); assertNull(card); assertTrue(ringer.desk.rings.isEmpty())
    assertTrue(shadowOf(service!!.get()).isStoppedBySelf)
  }
  @Test fun theTrialRingsWithoutAnOrderOrAServer() {
    ringer.tryOut(5000); serve()
    assertFalse(rings); assertEquals("تجربة الرنين تبدأ بعد ثوانٍ", card!!.title)
    pass(5100)
    assertTrue(rings); assertEquals("تجربة الرنين", card!!.title); assertNotNull(card!!.fullScreenIntent)
    touch("أقبل الطلب"); pass(600)
    assertEquals("وصلك الرنين", card!!.title); assertTrue(ringer.store.triedAt > 0)
    assertTrue(stub.asked.isEmpty()); assertTrue(left.isEmpty())
  }
  @Test fun aLockedPhoneIsNotKeptAwakeAfterTheRing() {
    val power = app.getSystemService(PowerManager::class.java); assertNotNull(power)
    arrives(); touch("أقبل الطلب"); pass(300)
    assertFalse(awake)
  }
}
