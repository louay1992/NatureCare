package net.naturecare.marketer.metalogin

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class MetaLoginRequestTest {
  private val token = "0123456789abcdef0123456789abcdef"

  @Test
  fun acceptsTheServerReply() {
    val request = MetaLoginRequest.parse("1234567890", token, listOf("pages_show_list", "instagram_basic"))
    assertEquals(listOf("pages_show_list", "instagram_basic"), request.permissions)
  }

  @Test
  fun neverWidensWhatTheMarketerIsAskedToGrant() {
    assertThrows(IllegalArgumentException::class.java) {
      MetaLoginRequest.parse("1234567890", token, listOf("pages_show_list", "ads_management"))
    }
    assertThrows(IllegalArgumentException::class.java) {
      MetaLoginRequest.parse("1234567890", token, listOf("instagram_basic"))
    }
    assertThrows(IllegalArgumentException::class.java) {
      MetaLoginRequest.parse("1234567890", token, listOf("pages_show_list", "pages_show_list"))
    }
  }

  @Test
  fun refusesAMalformedAppIdOrClientToken() {
    assertThrows(IllegalArgumentException::class.java) { MetaLoginRequest.parse("12ab", token, listOf("pages_show_list")) }
    assertThrows(IllegalArgumentException::class.java) {
      MetaLoginRequest.parse("1234567890", "not-a-token", listOf("pages_show_list"))
    }
  }

  @Test
  fun errorTextNeverCarriesATokenOrCode() {
    val message = MetaLoginOutcome.safeMessage("failed access_token=EAAB123456789012345 code=abc&x=1 EAAGm0PX4ZCpsBAxyzxyzxyz")
    assertFalse(message.contains("EAAB123456789012345"))
    assertFalse(message.contains("abc&"))
    assertFalse(message.contains("EAAGm0PX4ZCpsBAxyzxyzxyz"))
    assertTrue(MetaLoginOutcome.safeMessage("x".repeat(500)).length <= 200)
  }

  @Test
  fun successReportsSortedPermissions() {
    val map = MetaLoginOutcome.Success("t", "42", listOf("pages_show_list", "instagram_basic"), listOf("business_management")).toMap()
    assertEquals("success", map["status"])
    assertEquals(listOf("instagram_basic", "pages_show_list"), map["granted"])
  }
}
