package net.naturecare.marketer.metalogin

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
    // screen finishes, whatever React Native is doing.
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
    // would still be there when a new consent starts. The new consent ends it first (PendingConsentStore.keep), so a
    // late close of an older Facebook screen can never clear the new identifiers.
    var ended = 0
    RestoredConsentWatch.started { ended++ }
    RestoredConsentWatch.end()
    assertEquals(1, ended)
    // The older screen's late close, or a second consent, finds nothing left to end.
    RestoredConsentWatch.end()
    assertEquals(1, ended)
  }

  @Test
  fun missingOrMalformedValuesRestoreNothing() {
    assertNull(PendingConsent.restore(null, token))
    assertNull(PendingConsent.restore(appId, null))
    assertNull(PendingConsent.restore("12ab", token))
    assertNull(PendingConsent.restore(appId, "EAAGuserToken"))
  }
}
