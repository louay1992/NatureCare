package net.naturecare.marketer.metalogin

/**
 * What the app may ask Meta for. The server sends the app id, the Client Token and the permissions; the module refuses
 * anything outside this shape so a changed reply can never widen what the marketer is asked to grant.
 */
data class MetaLoginRequest(val appId: String, val clientToken: String, val permissions: List<String>) {
  companion object {
    val allowedPermissions = setOf("pages_show_list", "pages_read_engagement", "instagram_basic", "business_management")
    private val appIdPattern = Regex("^[0-9]{5,30}$")
    private val clientTokenPattern = Regex("^[0-9a-f]{32}$")

    fun parse(appId: String, clientToken: String, permissions: List<String>): MetaLoginRequest {
      require(appIdPattern.matches(appId)) { "Invalid Meta app id" }
      require(clientTokenPattern.matches(clientToken)) { "Invalid Meta client token" }
      val unique = permissions.distinct()
      require(unique.isNotEmpty() && unique.size == permissions.size) { "Invalid Meta permissions" }
      require(unique.all { it in allowedPermissions }) { "Unexpected Meta permission" }
      require("pages_show_list" in unique) { "The Page list permission is required" }
      return MetaLoginRequest(appId, clientToken, unique)
    }
  }
}

/** The result handed to JavaScript. The token goes to the NatureCare server only; it is never stored on the phone. */
sealed class MetaLoginOutcome {
  abstract fun toMap(): Map<String, Any>

  data class Success(val accessToken: String, val userId: String, val granted: List<String>, val declined: List<String>) :
    MetaLoginOutcome() {
    override fun toMap() = mapOf(
      "status" to "success", "accessToken" to accessToken, "userId" to userId,
      "granted" to granted.sorted(), "declined" to declined.sorted(),
    )
  }

  object Cancelled : MetaLoginOutcome() {
    override fun toMap() = mapOf<String, Any>("status" to "cancelled")
  }

  /** The Facebook app is missing, disabled or Meta turned the app switch off for this app. */
  data class Unavailable(val reason: String) : MetaLoginOutcome() {
    override fun toMap() = mapOf<String, Any>("status" to "unavailable", "reason" to reason)
  }

  data class Failed(val message: String) : MetaLoginOutcome() {
    override fun toMap() = mapOf<String, Any>("status" to "error", "message" to safeMessage(message))
  }

  companion object {
    /** Meta's error text can echo request details; keep a short, token-free line for the diagnostics only. */
    fun safeMessage(message: String?): String =
      (message ?: "Meta login failed")
        .replace(Regex("(access_token|code|signed_request|client_token)=[^&\\s]+", RegexOption.IGNORE_CASE), "$1=…")
        .replace(Regex("EAA[A-Za-z0-9]{10,}"), "…")
        .take(200)
  }
}
