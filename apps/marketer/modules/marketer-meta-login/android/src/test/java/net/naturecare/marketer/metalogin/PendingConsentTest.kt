package net.naturecare.marketer.metalogin

import android.content.SharedPreferences
import java.lang.reflect.Proxy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PendingConsentTest {
  private val appId = "1234567890"
  private val token = "0123456789abcdef0123456789abcdef"

  @Test
  fun aConsentStillOpenIsRestoredForTheRecreatedProcess() {
    assertEquals(PendingConsent(appId, token), PendingConsent.restore(appId, token))
  }

  @Test
  fun aConsentLeftOpenForHoursIsStillRestoredSoTheAppDoesNotStopOnReturn() {
    // Android can bring FacebookActivity back from the recent apps long after the server's attempt ended. The app must
    // not stop then: the two public identifiers come back whatever the age, and the server reports the expired attempt.
    val restored = PendingConsent.restore(appId, token)
    assertEquals(appId, restored?.appId)
    assertEquals(token, restored?.clientToken)
  }

  @Test
  fun theConsentEndsOnlyWhenTheFacebookScreenClosesForGood() {
    // In a recreated process the answer may never reach the module, so the store is cleared when Facebook's own
    // screen is destroyed after finishing, whatever React Native is doing.
    assertTrue(PendingConsent.consentEnded("com.facebook.FacebookActivity", finishing = true))
    // A rotation does not destroy it (its manifest handles orientation and size). Any other recreation, or Android
    // reclaiming it while the Facebook app is in front, destroys it without finishing: the consent is still open.
    assertFalse(PendingConsent.consentEnded("com.facebook.FacebookActivity", finishing = false))
    // Other screens closing (the app's own, an image picker) say nothing about the consent.
    assertFalse(PendingConsent.consentEnded("net.naturecare.marketer.MainActivity", finishing = true))
    assertFalse(PendingConsent.consentEnded("com.facebook.CustomTabMainActivity", finishing = true))
  }

  @Test
  fun aNewConsentEndsTheWatchARestoredConsentLeftInThisProcess() {
    // After a restore, the provider watches for Facebook's screen to close. If that screen never comes back, the watch
    // would still be there when a new consent starts. Keeping the new consent ends it before writing, so a late close
    // of an older Facebook screen can never clear the new identifiers.
    val events = mutableListOf<String>()
    val stored = recordingStore(events)
    val request = MetaLoginRequest.parse(appId, token, listOf("pages_show_list"))
    RestoredConsentWatch.started { events += "watch ended" }
    PendingConsentStore.keep(stored, request)
    assertEquals(listOf("watch ended", "clear", "appId=$appId", "clientToken=$token", "commit"), events)
    // A second consent, or the watch clearing itself, finds nothing left to end. A late close of the older screen never
    // reaches the watch: ending it unregistered its callbacks.
    events.clear()
    PendingConsentStore.keep(stored, request)
    assertEquals(listOf("clear", "appId=$appId", "clientToken=$token", "commit"), events)
  }

  /** Private storage that records each write, in order. */
  private fun recordingStore(events: MutableList<String>): SharedPreferences {
    lateinit var editor: SharedPreferences.Editor
    editor = Proxy.newProxyInstance(javaClass.classLoader, arrayOf(SharedPreferences.Editor::class.java)) { _, method, args ->
      when (method.name) {
        "clear" -> editor.also { events += "clear" }
        "putString" -> editor.also { events += "${args[0]}=${args[1]}" }
        "commit" -> true.also { events += "commit" }
        else -> throw UnsupportedOperationException(method.name)
      }
    } as SharedPreferences.Editor
    return Proxy.newProxyInstance(javaClass.classLoader, arrayOf(SharedPreferences::class.java)) { _, method, _ ->
      if (method.name == "edit") editor else throw UnsupportedOperationException(method.name)
    } as SharedPreferences
  }

  @Test
  fun missingOrMalformedValuesRestoreNothing() {
    assertNull(PendingConsent.restore(null, token))
    assertNull(PendingConsent.restore(appId, null))
    assertNull(PendingConsent.restore("12ab", token))
    assertNull(PendingConsent.restore(appId, "EAAGuserToken"))
  }
}
