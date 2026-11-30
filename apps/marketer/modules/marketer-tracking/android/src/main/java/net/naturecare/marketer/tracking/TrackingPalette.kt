package net.naturecare.marketer.tracking

import android.graphics.Color
import org.json.JSONObject

data class TrackingPalette(val from: Int, val to: Int, val ink: Int, val muted: Int) {
  companion object {
    private fun color(raw: JSONObject, key: String) = raw.getString(key).also { require(Regex("#[0-9a-fA-F]{6}").matches(it)) }.let(Color::parseColor)
    fun parse(json: String?): TrackingPalette = try {
      val raw = JSONObject(json ?: "")
      TrackingPalette(color(raw,"from"),color(raw,"to"),color(raw,"ink"),color(raw,"muted"))
    } catch (_: Exception) { TrackingPalette(Color.rgb(15,55,34),Color.rgb(25,88,53),Color.WHITE,Color.rgb(218,235,205)) }
  }
}
