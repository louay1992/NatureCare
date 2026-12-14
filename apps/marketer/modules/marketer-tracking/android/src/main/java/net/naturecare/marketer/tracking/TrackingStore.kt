package net.naturecare.marketer.tracking

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** One lock spans binding checks, persistence and presentation, including logout versus an FCM callback. */
class TrackingStore(private val context: Context) {
  // Trust only this installed package. The push payload never chooses the variant.
  val scope = if (context.packageName == "net.naturecare.supervisor" || context.packageName == "net.naturecare.supervisor.preview") "supervisor" else "marketer"
  private val prefs = context.getSharedPreferences("nc_order_tracking", Context.MODE_PRIVATE)
  fun binding() = prefs.getString("binding", "").orEmpty()
  fun accepts(scope: String?, binding: String?) = scope == this.scope && !binding.isNullOrBlank() && binding == binding()
  fun enabled() = prefs.getBoolean("enabled", true)
  fun showProfit() = prefs.getBoolean("profit", false)
  fun showNotes() = prefs.getBoolean("notes", false)
  fun palette() = TrackingPalette.parse(prefs.getString("palette", null))
  fun reducedMotion() = prefs.getBoolean("reduced", false)
  fun bound() = binding().isNotBlank()
  fun bind(owner: String, binding: String) = synchronized(lock) {
    if (this.binding() != binding || prefs.getString("owner", "") != owner) {
      clear(); prefs.edit().putString("owner", owner).putString("binding", binding).commit()
    }
  }
  fun configure(enabled: Boolean, profit: Boolean, notes: Boolean = false, palette: String? = null, reduced: Boolean = false) = synchronized(lock) {
    if (enabled() == enabled && showProfit() == profit && showNotes() == notes && prefs.getString("palette", null) == palette && reducedMotion() == reduced) return@synchronized
    prefs.edit().putBoolean("enabled", enabled).putBoolean("profit", profit).putBoolean("notes", notes).putString("palette", palette).putBoolean("reduced", reduced).commit()
    TrackingPresentation.cancelAll(context, false)
    // Updating a privacy preference re-renders existing surfaces without alerting again.
    if (enabled) rows().filter { !muted(it.id) }.take(5).forEach { TrackingPresentation.post(context, it, false) }
    TrackingWidget.refresh(context)
  }
  fun clear() = synchronized(lock) {
    prefs.edit().clear().commit(); TrackingPresentation.cancelAll(context); TrackingWidget.refresh(context)
  }
  private fun all(): List<TrackingOrder> = try {
    val a = JSONArray(prefs.getString("orders", "[]")); (0 until a.length()).mapNotNull { TrackingOrder.parse(a.getJSONObject(it)) }
  } catch (_: Exception) { emptyList() }
  fun rows() = all().filter { it.visible() && !excluded(it.id) }.sortedWith(compareBy<TrackingOrder> { it.terminal }.thenByDescending { it.updatedAt })
  private fun excluded(id: String) = id in (prefs.getStringSet("excluded", emptySet()) ?: emptySet())
  fun muted(id: String) = id in (prefs.getStringSet("muted", emptySet()) ?: emptySet())
  fun mute(id: String, binding: String?) = synchronized(lock) {
    if (!accepts(scope, binding)) return@synchronized
    prefs.edit().putStringSet("muted", (prefs.getStringSet("muted", emptySet()) ?: emptySet()) + id).commit()
    TrackingPresentation.cancel(context, id)
  }
  fun accept(scope: String?, binding: String?, row: TrackingOrder, alert: Boolean = true): Boolean = synchronized(lock) {
    if (!accepts(scope, binding) || excluded(row.id)) return@synchronized false
    val rows = all().toMutableList(); val old = rows.find { it.id == row.id }
    if (old != null && old.revision >= row.revision) return@synchronized false
    rows.removeAll { it.id == row.id }; rows.add(row)
    // Retain version tombstones for terminal orders so late data cannot restart an old delivery.
    val keep = rows.sortedByDescending { it.updatedAt }.take(100)
    prefs.edit().putString("orders", JSONArray(keep.map { it.json() }).toString()).commit()
    if (!row.visible() || !enabled()) TrackingPresentation.cancel(context, row.id)
    else if (!muted(row.id)) TrackingPresentation.post(context, row, alert && old?.status != row.status)
    TrackingWidget.refresh(context)
    true
  }
  fun sync(scope: String?, binding: String?, incoming: List<TrackingOrder>, asOf: Long = System.currentTimeMillis()) = synchronized(lock) {
    if (!accepts(scope, binding)) return@synchronized
    // The feed is an authoritative full snapshot. Remove records no longer owned or visible.
    val ids = incoming.map { it.id }.toSet()
    all().filter { it.id !in ids && it.updatedAt <= asOf }.forEach { TrackingPresentation.cancel(context, it.id) }
    prefs.edit().putStringSet("excluded", (all().filter { it.updatedAt <= asOf }.map { it.id }.toSet() - ids)).commit()
    incoming.forEach { accept(scope, binding, it, false) }
    TrackingWidget.refresh(context)
  }
  companion object { val lock = Any() }
}
