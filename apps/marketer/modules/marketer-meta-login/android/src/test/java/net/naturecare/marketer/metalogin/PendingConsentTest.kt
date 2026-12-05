package net.naturecare.marketer.metalogin

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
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
  fun missingOrMalformedValuesRestoreNothing() {
    assertNull(PendingConsent.restore(null, token))
    assertNull(PendingConsent.restore(appId, null))
    assertNull(PendingConsent.restore("12ab", token))
    assertNull(PendingConsent.restore(appId, "EAAGuserToken"))
  }
}
