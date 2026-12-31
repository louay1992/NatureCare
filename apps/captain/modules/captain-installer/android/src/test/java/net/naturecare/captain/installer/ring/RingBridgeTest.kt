package net.naturecare.captain.installer.ring

import android.Manifest
import android.app.ActivityManager
import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Build
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.shadows.ShadowBuild
import org.robolectric.shadows.ShadowNotificationManager
import java.util.concurrent.Executor

/** The phone's answer to whether a page may stand over the lock, which the test phone does not know. */
@Implements(NotificationManager::class)
class PageShadow : ShadowNotificationManager() {
  @Implementation(minSdk = 34) fun canUseFullScreenIntent() = allows
  companion object { var allows = true }
}

/** What the open app is told about the ring, and whether this phone is ready for it. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], shadows = [PageShadow::class])
class RingBridgeTest {
  private val app: Application = RuntimeEnvironment.getApplication()
  private val minute = RingDesk.MINUTE
  private val order = "00000000-0000-4000-8000-0000000000aa"
  private val system = app.getSystemService(NotificationManager::class.java)
  private val prefs = app.getSharedPreferences("native-push-v1", Context.MODE_PRIVATE)
  private lateinit var ringer: Ringer
  private lateinit var bridge: RingBridge

  @Before fun prepare() {
    PageShadow.allows = true
    shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
    prefs.edit().clear().putString("installation_id", "phone").putString("secret", "a".repeat(64)).putString("account_id", "owner").putString("binding_id", "binding").putString("token", "token").commit()
    ringer = Ringer(app, RingServer("http://127.0.0.1:1", "key", 50, 50), Executor { }).also { Ringer.shared = it }
    bridge = RingBridge(app, ringer)
  }
  @After fun close() { ringer.clear(); Ringer.shared = null }
  private fun arrives() { val wall = System.currentTimeMillis()
    ringer.hear(mapOf("kind" to "express_ring", "order_id" to order, "now" to "$wall", "until" to "${wall + 5 * minute}", "start" to "${wall + 9 * minute}", "number" to "3055",
      "area" to "المزة", "base" to "15000", "fee" to "30000", "factor" to "2", "near" to "4", "active" to "6")) }
  private fun near(expected: Long, value: Any?) = assertTrue("$value is about $expected", value as Double in expected - 1500.0..expected.toDouble())

  @Test fun saysNothingWhileNothingRings() { assertNull(bridge.state()) }

  @Test fun tellsTheAppWhatStandsOnTheCardWithTheAmountsAndWithoutThem() {
    arrives()
    val ring = bridge.state()!!
    assertEquals(listOf(order, "rings", false, null, null), listOf("order", "stage", "trial", "ask", "answer").map(ring::get))
    assertEquals("المزة", ring["area"])
    near(5 * minute, ring["left"]); near(5 * minute, ring["span"])
    assertEquals(mapOf("title" to "طلب سريع في المزة", "text" to "بضعف أجرتك المعتادة"), ring["plain"])
    assertEquals(mapOf("title" to "طلب سريع في المزة", "text" to "أجرتك 30,000 ل.س، بدل 15,000"), ring["full"])
    ringer.ask(ring["key"] as String, Answer.DECLINE)
    assertEquals("decline", bridge.state()!!["ask"])
    assertEquals("تعتذر عن هذا الطلب؟", (bridge.state()!!["plain"] as Map<*, *>)["title"])
    SystemClock.sleep(1000); ringer.answer(ring["key"] as String, Answer.DECLINE)
    assertEquals(listOf("sends", "decline", null, false), listOf("stage", "answer", "ask", "checks").map(bridge.state()!!::get))
    assertEquals("the fee stays while his answer is on its way", "أجرتك 30,000 ل.س، بدل 15,000", (bridge.state()!!["full"] as Map<*, *>)["text"])
  }

  @Test fun answersAreGivenByTheWordsOfTheApp() {
    arrives()
    val key = bridge.state()!!["key"] as String
    bridge.ask(key, "accept"); assertEquals("accept", bridge.state()!!["ask"])
    bridge.ask(key, null); assertNull(bridge.state()!!["ask"])
    bridge.ask(key, "something"); assertNull("a word it does not know asks nothing", bridge.state()!!["ask"])
    bridge.answer(key, "something"); assertEquals("and answers nothing", "rings", bridge.state()!!["stage"])
    SystemClock.sleep(1000); bridge.answer(key, "accept"); assertEquals("sends", bridge.state()!!["stage"])
  }

  @Test fun aReadyPhone() {
    shadowOf(app.getSystemService(PowerManager::class.java)).setIgnoringBatteryOptimizations(app.packageName, true)
    val audio = app.getSystemService(AudioManager::class.java)
    audio.setStreamVolume(AudioManager.STREAM_ALARM, audio.getStreamMaxVolume(AudioManager.STREAM_ALARM), 0)
    assertEquals(mapOf("notices" to "on", "page" to true, "free" to true, "volume" to 1.0, "hush" to false, "start" to false), bridge.ready())
  }

  @Test fun namesWhatKeepsThePhoneFromRinging() {
    assertEquals("its battery may hold the app back", false, bridge.ready()["free"])
    prefs.edit().remove("binding_id").commit()
    assertEquals("no message can reach it", "unbound", bridge.ready()["notices"])
    RingNotices(app).ready
    system.deleteNotificationChannel(RingNotices.CHANNEL)
    system.createNotificationChannel(NotificationChannel(RingNotices.CHANNEL, "رنين", NotificationManager.IMPORTANCE_NONE))
    assertEquals("he switched the ring alone off", "channel", bridge.ready()["notices"])
    shadowOf(system).setNotificationsEnabled(false)
    assertEquals("off", bridge.ready()["notices"])
    PageShadow.allows = false
    assertEquals(false, bridge.ready()["page"])
    app.getSystemService(AudioManager::class.java).setStreamVolume(AudioManager.STREAM_ALARM, 0, 0)
    assertEquals(0.0, bridge.ready()["volume"])
    system.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_NONE)
    assertEquals("nothing is heard in total silence", true, bridge.ready()["hush"])
  }
  @Test fun aPhoneThatStopsClosedAppsIsNamed() {
    ShadowBuild.setManufacturer("Xiaomi")
    assertEquals(true, bridge.ready()["start"])
    ShadowBuild.setManufacturer("Google")
    assertEquals(false, bridge.ready()["start"])
  }

  private fun opens(what: String): Intent { val seen = mutableListOf<Intent>(); assertTrue(what, bridge.fix(what) { seen += it }); return seen.single() }
  @Test fun opensThePageOfThePhoneThatMendsIt() {
    shadowOf(system).setNotificationsEnabled(false)
    opens("notices").run { assertEquals(Settings.ACTION_APP_NOTIFICATION_SETTINGS, action); assertEquals(app.packageName, getStringExtra(Settings.EXTRA_APP_PACKAGE)) }
    shadowOf(system).setNotificationsEnabled(true)
    opens("notices").run { assertEquals(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS, action); assertEquals(RingNotices.CHANNEL, getStringExtra(Settings.EXTRA_CHANNEL_ID)) }
    opens("page").run { assertEquals(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, action); assertEquals("package:${app.packageName}", dataString) }
    opens("free").run { assertEquals(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, action); assertEquals("package:${app.packageName}", dataString) }
    shadowOf(app.getSystemService(PowerManager::class.java)).setIgnoringBatteryOptimizations(app.packageName, true)
    shadowOf(app.getSystemService(ActivityManager::class.java)).setBackgroundRestricted(true)
    assertEquals("the battery is no longer asked, and he forbade it in the settings of the app", false, bridge.ready()["free"])
    assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, opens("free").action)
  }
  @Test fun aPhoneWithoutThatPageOpensTheSettingsOfTheApp() {
    ShadowBuild.setManufacturer("Xiaomi")
    val seen = mutableListOf<String?>()
    assertTrue(bridge.fix("start") { seen += it.action; if (it.action != Settings.ACTION_APPLICATION_DETAILS_SETTINGS) throw ActivityNotFoundException() })
    assertEquals("miui.intent.action.OP_AUTO_START", seen.first())
    assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, seen.last())
    assertFalse("and says so when even that is missing", bridge.fix("start") { throw SecurityException() })
  }
  @Test fun raisesTheVolumeOnlyWhenHeAsks() {
    val audio = app.getSystemService(AudioManager::class.java)
    audio.setStreamVolume(AudioManager.STREAM_ALARM, 0, 0)
    bridge.ready(); assertEquals(0, audio.getStreamVolume(AudioManager.STREAM_ALARM))
    assertTrue(bridge.fix("volume") { fail("no page is opened for it") })
    assertTrue((bridge.ready()["volume"] as Double) >= 0.8)
  }

  @Test fun keepsHisChoicesAndTheLookOfTheApp() {
    assertEquals(mapOf("tone" to "bloom", "loud" to true, "shake" to true, "tried" to 0.0), bridge.choices())
    bridge.choose(mapOf("tone" to "bell", "loud" to false))
    assertEquals(mapOf("tone" to "bell", "loud" to false, "shake" to true, "tried" to 0.0), bridge.choices())
    bridge.choose(mapOf("shake" to false, "tone" to "unknown"))
    assertEquals("a tone it does not know changes nothing", mapOf("tone" to "bell", "loud" to false, "shake" to false, "tried" to 0.0), bridge.choices())
    bridge.look(1.15, still = true, plain = true)
    assertEquals(listOf(1.15f, true, true), ringer.store.run { listOf(letters, still, plain) })
  }
  /** He answers on the page of the order: that page speaks to the server itself, and the phone falls silent with his touch. */
  @Test fun isSilentWhileTheAppCarriesHisAnswer() {
    ringer.starter = { }
    arrives()
    org.robolectric.Robolectric.buildService(RingService::class.java).create().startCommand(0, 1)
    assertTrue("rings", ringer.sound.voice.sounds)
    bridge.carry(order, true)
    assertFalse(ringer.sound.voice.sounds)
    assertEquals("its minute goes on", "rings", bridge.state()!!["stage"])
    bridge.carry(order, false)
    assertTrue("it was not recorded, so it rings again", ringer.sound.voice.sounds)
    bridge.carry(order, true)
    shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(15_100))
    assertTrue("an app that never says how it ended does not keep the offer quiet", ringer.sound.voice.sounds)
    ringer.settle(order, "accepted")
    assertFalse(ringer.sound.voice.sounds)
  }
  @Test fun letsHimHearAToneAndStopsBeforeItBothers() {
    bridge.hear("bell")
    assertTrue(bridge.heard)
    shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(3200))
    assertFalse(bridge.heard)
    bridge.hear("bell"); arrives(); bridge.hear("beat")
    assertFalse("a real offer is the only thing heard", bridge.heard)
  }
  /** Found by an independent reader (30 December 2026): the end of the tone he listened to ended the shaking of the offer that had begun to ring. */
  @Test fun anOfferEndsTheToneHeListensToAndShakesOnByItself() {
    val phone = shadowOf(app.getSystemService(android.os.VibratorManager::class.java).defaultVibrator)
    ringer.starter = { }
    bridge.hear("bell"); assertTrue(bridge.heard && phone.isVibrating)
    arrives(); org.robolectric.Robolectric.buildService(RingService::class.java).create().startCommand(0, 1)
    assertEquals(Voice(sounds = true, shakes = true), ringer.sound.voice); assertFalse("one tone at a time", bridge.heard)
    shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(5000))
    assertTrue(ringer.sound.voice.sounds); assertTrue("the phone still shakes", phone.isVibrating)
  }
  @Test fun theTrialWaitsUntilThePhoneIsLocked() {
    assertTrue(bridge.tryOut(6000.0))
    assertEquals(mapOf("soon" to true), bridge.state())
    shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(6001))
    assertEquals(listOf(true, "rings"), listOf("trial", "stage").map(bridge.state()!!::get))
    bridge.stopTrial()
    assertNull(bridge.state())
  }
  @Test @Config(sdk = [24]) fun anOlderPhoneHasFewerPages() {
    assertEquals(true, bridge.ready()["page"])
    assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, opens("notices").action)
    assertEquals(24, Build.VERSION.SDK_INT); assertTrue(SystemClock.elapsedRealtime() >= 0)
  }
}
