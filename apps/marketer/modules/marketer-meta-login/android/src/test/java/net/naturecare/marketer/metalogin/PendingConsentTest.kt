package net.naturecare.marketer.metalogin

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PendingConsentTest {
  private val appId = "1234567890"
  private val token = "0123456789abcdef0123456789abcdef"
  private val start = 1_800_000_000_000L

  @Test
  fun aConsentStillOpenIsRestoredForTheRecreatedProcess() {
    assertEquals(PendingConsent(appId, token), PendingConsent.restore(appId, token, start, start + 60_000L))
    assertEquals(PendingConsent(appId, token), PendingConsent.restore(appId, token, start, start + PendingConsent.LIFETIME_MS))
  }

  @Test
  fun anAttemptPastItsLifeOrFromTheFutureRestoresNothing() {
    assertNull(PendingConsent.restore(appId, token, start, start + PendingConsent.LIFETIME_MS + 1))
    assertNull(PendingConsent.restore(appId, token, start + 5 * 60_000L, start))
    assertNull(PendingConsent.restore(appId, token, 0L, start))
  }

  @Test
  fun missingOrMalformedValuesRestoreNothing() {
    assertNull(PendingConsent.restore(null, token, start, start))
    assertNull(PendingConsent.restore(appId, null, start, start))
    assertNull(PendingConsent.restore("12ab", token, start, start))
    assertNull(PendingConsent.restore(appId, "EAAGuserToken", start, start))
  }
}
