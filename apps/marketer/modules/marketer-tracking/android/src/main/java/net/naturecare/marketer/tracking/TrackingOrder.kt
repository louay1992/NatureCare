package net.naturecare.marketer.tracking

import org.json.JSONObject
import java.time.Instant
import java.util.UUID

data class TrackingOrder(val id: String, val number: Long, val status: String, val revision: Long,
  val updatedAt: Long, val started: Boolean, val profit: Double?, val recorded: Boolean) {
  val terminal get() = status in setOf("delivered", "cancelled", "returned")
  val step get() = when (status) { "new" -> 0; "assigned" -> 1; "delivered" -> 3; else -> 2 }
  val label get() = when (status) {
    "delivered" -> "تم توصيل الطلب"; "cancelled" -> "أُلغي الطلب"; "returned" -> "أُعيد الطلب"
    "no_answer" -> "بانتظار ردّ الزبون"; "closed" -> "العنوان مغلق"; "other" -> "يحتاج متابعتك"
    "assigned" -> "مع الكابتن"; "new" -> "تم التسجيل"; else -> "قيد التوصيل"
  }
  fun visible(now: Long = System.currentTimeMillis()) = started && (!terminal || now - updatedAt < LIFETIME)
  fun json() = JSONObject().put("id", id).put("order_no", number).put("status", status).put("revision", revision)
    .put("updated_at", Instant.ofEpochMilli(updatedAt).toString()).put("started", started)
    .put("profit", profit ?: JSONObject.NULL).put("profit_recorded", recorded)
  companion object {
    const val LIFETIME = 24 * 60 * 60 * 1000L
    fun parse(raw: JSONObject): TrackingOrder? = try {
      val id = raw.getString("id"); require(UUID.fromString(id).toString() == id.lowercase())
      val number = raw.getLong("order_no"); val revision = raw.getLong("revision")
      require(number > 0 && revision >= 0)
      val status = raw.getString("status")
      require(status in setOf("new", "assigned", "in_delivery", "no_answer", "closed", "other", "delivered", "cancelled", "returned"))
      val updated = Instant.parse(raw.getString("updated_at")).toEpochMilli()
      require(updated <= System.currentTimeMillis() + 60000)
      val profit = if (raw.isNull("profit")) null else raw.getDouble("profit").also { require(it.isFinite()) }
      TrackingOrder(id, number, status, revision, updated, raw.getBoolean("started"), profit, raw.getBoolean("profit_recorded"))
    } catch (_: Exception) { null }
  }
}
