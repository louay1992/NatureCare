package net.naturecare.captain.installer.ring

import android.os.SystemClock
import net.naturecare.captain.installer.BuildConfig
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** This phone as the server knows it: what lets it answer for the captain without opening the app. */
data class Phone(val installation: String, val secret: String, val binding: String)

/** Tells the server his answer straight from the phone. An answer said twice is recorded once, and is told how the first one ended. */
class RingServer(private val url: String = BuildConfig.SUPABASE_URL + "/functions/v1/native-device", private val key: String = BuildConfig.SUPABASE_ANON_KEY,
  private val connect: Int = 2500, private val read: Int = 7000) {

  /** Says [answer], or with null that the phone rings, and hears how the offer stands. It waits for the reply, so never call it from the main thread. */
  fun say(answer: Answer?, offer: RingOffer, phone: Phone): Reply {
    if (phone.secret.isEmpty() || phone.binding.isEmpty()) return Reply.Refused
    val action = when (answer) { Answer.ACCEPT -> "offer_accept"; Answer.DECLINE -> "offer_decline"; null -> "offer_ring" }
    val body = JSONObject().put("action", action).put("installation_id", phone.installation).put("secret", phone.secret)
      .put("app_scope", "captain").put("binding_id", phone.binding).put("order_id", offer.order).put("until", offer.until)
      .toString().toByteArray(Charsets.UTF_8)
    val conn = URL(url).openConnection() as HttpURLConnection
    try {
      conn.requestMethod = "POST"; conn.connectTimeout = connect; conn.readTimeout = read; conn.instanceFollowRedirects = false
      conn.setRequestProperty("Content-Type", "application/json"); conn.setRequestProperty("apikey", key)
      // No connection is kept for a later answer: on one that had died meanwhile nobody could tell him that his answer never left the phone.
      conn.setRequestProperty("Connection", "close")
      conn.doOutput = true; conn.setFixedLengthStreamingMode(body.size)
      // Until here nothing has left the phone, and after it nobody knows until the reply comes.
      try { conn.connect() } catch (_: IOException) { return Reply.NotSent }
      val asked = SystemClock.elapsedRealtime()
      conn.outputStream.use { it.write(body) }
      val code = conn.responseCode
      val heard = SystemClock.elapsedRealtime()
      val text = (if (code < 400) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText().take(8192) }.orEmpty()
      return when {
        code == 200 -> stands(text, asked, heard)
        code == 403 && said(text)?.optString("state") == "refused" -> Reply.Refused
        code < 500 -> Reply.NotRecorded
        else -> Reply.Silent
      }
    } catch (_: IOException) { return Reply.Silent } finally { conn.disconnect() }
  }

  private fun said(text: String) = try { JSONObject(text) } catch (_: JSONException) { null }
  private fun stands(text: String, asked: Long, heard: Long): Reply {
    val it = said(text) ?: return Reply.Silent
    val state = it.optString("state").ifEmpty { return Reply.Silent }
    fun long(name: String) = if (it.isNull(name)) null else it.optLong(name)
    fun word(name: String) = if (it.isNull(name)) null else it.optString(name)
    return Reply.Stands(state, long("now"), asked, heard, word("number"), long("start"), word("next"))
  }
}
