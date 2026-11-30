package net.naturecare.marketer.tracking

import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

data class TrackingOrder(val id: String, val number: Long, val status: String, val revision: Long,
  val updatedAt: Long, val started: Boolean, val profit: Double?, val recorded: Boolean, val note: String? = null) {
  val terminal get() = status in setOf("delivered", "cancelled", "returned")
  val step get() = when (status) { "new" -> 0; "assigned" -> 1; "delivered" -> 3; else -> 2 }
  val label get() = when (status) {
    "delivered" -> "تم توصيل الطلب"; "cancelled" -> "أُلغي الطلب"; "returned" -> "أُعيد الطلب"
    "no_answer" -> "بانتظار ردّ الزبون"; "closed" -> "العنوان مغلق"; "other" -> "ملاحظة من الكابتن"
    "assigned" -> "مع الكابتن"; "new" -> "تم التسجيل"; else -> "قيد التوصيل"
  }
  fun visible(now: Long = System.currentTimeMillis()) = started && (!terminal || now - updatedAt < LIFETIME)
  fun json() = JSONObject().put("id", id).put("order_no", number).put("status", status).put("revision", revision)
    .put("updated_at", formatTimestamp(updatedAt)).put("started", started)
    .put("status_note", note ?: JSONObject.NULL)
    .put("profit", profit ?: JSONObject.NULL).put("profit_recorded", recorded)
  companion object {
    // java.time is unavailable on our supported Android 7 phones. Normalize Postgres fractional seconds
    // before using the platform date parser, which works from API 24 without a desugaring runtime.
    fun timestamp(value: String): Long {
      val parts = Regex("^(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2})(?:\\.(\\d{1,9}))?(Z|[+-]\\d{2}:\\d{2})$").matchEntire(value)
        ?: throw IllegalArgumentException("Invalid tracking timestamp")
      val normalized = parts.groupValues[1] + "." + parts.groupValues[2].padEnd(3, '0').take(3) + parts.groupValues[3]
      return requireNotNull(SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.US).apply { isLenient = false }.parse(normalized)).time
    }
    private fun formatTimestamp(value: Long) = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.US)
      .apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date(value))
    const val LIFETIME = 24 * 60 * 60 * 1000L
    fun parse(raw: JSONObject): TrackingOrder? = try {
      val id = raw.getString("id"); require(UUID.fromString(id).toString() == id.lowercase())
      val number = raw.getLong("order_no"); val revision = raw.getLong("revision")
      require(number > 0 && revision >= 0)
      val status = raw.getString("status")
      require(status in setOf("new", "assigned", "in_delivery", "no_answer", "closed", "other", "delivered", "cancelled", "returned"))
      val updated = timestamp(raw.getString("updated_at"))
      require(updated <= System.currentTimeMillis() + 60000)
      val profit = if (raw.isNull("profit")) null else raw.getDouble("profit").also { require(it.isFinite()) }
      TrackingOrder(id, number, status, revision, updated, raw.getBoolean("started"), profit, raw.getBoolean("profit_recorded"), (raw.opt("status_note") as? String)?.trim()?.take(600)?.takeIf { status == "other" && it.isNotBlank() })
    } catch (_: Exception) { null }
  }
}
