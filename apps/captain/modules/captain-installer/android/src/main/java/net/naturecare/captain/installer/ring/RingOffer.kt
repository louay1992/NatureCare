package net.naturecare.captain.installer.ring

import org.json.JSONException
import org.json.JSONObject
import kotlin.math.roundToLong

/** One offer of a fast order as the server describes it. It never carries the customer's name, phone or address. */
data class RingOffer(
  val order: String,
  /** The end of the time to answer, by the server's clock. Offered to him again, the same order has another end, so the two together name an offer. */
  val until: Long,
  /** When he has to be on his way, by the server's clock. */
  val start: Long,
  val number: String,
  val area: String,
  val base: Long,
  val fee: Long,
  val factor: Double,
  /** His open orders in the same area, and all of them. */
  val near: Int,
  val active: Int,
  /** The phone's running time less the server's clock. The phone's own clock may be wrong, so it is only asked how long the message was on its way. */
  val shift: Long,
  /** A trial of the ring: there is no order behind it. */
  val trial: Boolean = false,
) {
  val key get() = "$order@$until"
  /** The end of the time to answer, on the phone's running time. */
  val end get() = until + shift

  fun save(): String = JSONObject().put("order_id", order).put("until", until).put("start", start).put("number", number)
    .put("area", area).put("base", base).put("fee", fee).put("factor", factor).put("near", near).put("active", active)
    .put("shift", shift).put("trial", trial).toString()

  companion object {
    private val uuid = Regex("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")
    private fun Map<String, String>.long(name: String) = get(name)?.toLongOrNull()
    private fun Map<String, String>.money(name: String) = get(name)?.toDoubleOrNull()?.takeIf { it.isFinite() }?.roundToLong() ?: 0

    /** [wall] is the phone's clock and [elapsed] its running time, both when the message arrived. */
    fun read(data: Map<String, String>, wall: Long, elapsed: Long): RingOffer? {
      val order = data["order_id"]?.takeIf(uuid::matches) ?: return null
      val now = data.long("now") ?: return null
      val until = data.long("until")?.takeIf { it > now } ?: return null
      val start = data.long("start") ?: return null
      // A clock that puts the message before it was sent, or after its end, is wrong and says nothing.
      val late = (wall - now).takeIf { it in 0..until - now } ?: 0
      return RingOffer(order, until, start, data["number"].orEmpty().take(24), data["area"].orEmpty().trim().take(60),
        data.money("base"), data.money("fee"), data["factor"]?.toDoubleOrNull()?.takeIf { it.isFinite() } ?: 0.0,
        data["near"]?.toIntOrNull() ?: 0, data["active"]?.toIntOrNull() ?: 0, shift = elapsed - now - late)
    }

    fun restore(text: String): RingOffer? = try {
      JSONObject(text).run {
        RingOffer(getString("order_id"), getLong("until"), getLong("start"), getString("number"), getString("area"), getLong("base"),
          getLong("fee"), getDouble("factor"), getInt("near"), getInt("active"), getLong("shift"), getBoolean("trial"))
      }
    } catch (_: JSONException) { null }
  }
}
