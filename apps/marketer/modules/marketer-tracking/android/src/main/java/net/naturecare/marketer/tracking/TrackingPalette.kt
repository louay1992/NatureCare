package net.naturecare.marketer.tracking

import android.graphics.Color
import org.json.JSONObject

/** The chosen theme's hero colours: the gradient, its text, its quieter text, and its accent (the 10% of 60/30/10). */
data class TrackingPalette(val from: Int, val to: Int, val ink: Int, val muted: Int, val accent: Int = DEFAULT_ACCENT) {
  companion object {
    /** The nature theme's heroAccent, for a palette saved by a version that did not send one. */
    val DEFAULT_ACCENT = Color.rgb(247,236,211)
    private fun color(raw: JSONObject, key: String) = raw.getString(key).also { require(Regex("#[0-9a-fA-F]{6}").matches(it)) }.let(Color::parseColor)
    fun parse(json: String?): TrackingPalette = try {
      val raw = JSONObject(json ?: "")
      TrackingPalette(color(raw,"from"),color(raw,"to"),color(raw,"ink"),color(raw,"muted"),if(raw.has("accent")) color(raw,"accent") else DEFAULT_ACCENT)
    } catch (_: Exception) { TrackingPalette(Color.rgb(15,55,34),Color.rgb(25,88,53),Color.WHITE,Color.rgb(218,235,205)) }
  }
}
