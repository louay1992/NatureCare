package net.naturecare.captain.installer

import android.content.Context
import android.app.NotificationManager
import androidx.work.*
import net.naturecare.captain.installer.ring.Ringer
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/** Same private preference file as the signed 1.0 host; never discard it on upgrade. */
class CaptainPushStore(private val context: Context, private val schedule: (() -> Unit)? = null) {
  private val prefs = context.getSharedPreferences("native-push-v1", Context.MODE_PRIVATE)
  fun state(): Map<String, Any> = synchronized(lock) { mapOf(
    "id" to prefs.getString("installation_id", "").orEmpty(),
    "secret" to prefs.getString("secret", "").orEmpty(),
    "token" to prefs.getString("token", "").orEmpty(),
    "binding" to prefs.getString("binding_id", "").orEmpty(),
    "owner" to prefs.getString("account_id", "").orEmpty(),
    "pendingUnbind" to prefs.getBoolean("pending_unbind", false),
    "generation" to prefs.getLong("generation", 0),
    "lastReceivedAt" to prefs.getLong("last_received_at", 0)
  ) }
  fun bind(id: String, secret: String, token: String, owner: String, binding: String, generation: Long) = synchronized(lock) {
    if (prefs.getLong("generation", 0) != generation) {
      prefs.edit().putBoolean("pending_unbind", true).commit()
      enqueue()
      throw IllegalArgumentException("تغير الحساب أثناء ربط الجهاز")
    }
    if (prefs.getString("account_id", "") != owner || prefs.getString("binding_id", "") != binding) {
      clearExchangeNotices()
      Ringer.forget(context)
    }
    require(id.isNotEmpty() && secret.length == 64 && owner.isNotEmpty() && binding.isNotEmpty())
    check(prefs.edit().putString("installation_id", id).putString("secret", secret)
      .putString("token", token).putString("account_id", owner).putString("binding_id", binding)
      .putBoolean("pending_unbind", false).commit())
  }
  fun clear() = synchronized(lock) {
    clearExchangeNotices()
    Ringer.forget(context)
    prefs.edit().remove("binding_id").remove("account_id").putBoolean("pending_unbind", true)
      .putLong("generation", prefs.getLong("generation", 0) + 1).commit()
    context.getSystemService(NotificationManager::class.java).cancelAll()
    enqueue()
  }
  fun accepts(scope: String?, binding: String?): Boolean = synchronized(lock) {
    scope == "captain" && !binding.isNullOrEmpty() && binding == prefs.getString("binding_id", "") &&
      !prefs.getString("account_id", "").isNullOrEmpty() && !prefs.getBoolean("pending_unbind", false)
  }
  fun presentIfAccepted(scope: String?, binding: String?, present: () -> Unit) = synchronized(lock) {
    if (accepts(scope, binding)) present()
  }
  // Never put credentials or the account identity in an external URL. The
  // private, bounded inbox survives a cold start and is erased on unbind.
  private val notices = context.getSharedPreferences("captain-exchange-notices-v1", Context.MODE_PRIVATE)
  private fun clearExchangeNotices() {
    notices.edit().clear().commit()
  }
  fun rememberExchange(tag: String, binding: String): Boolean = synchronized(lock) {
    if (!accepts("captain", binding) || !exchangeTag.matches(tag) || notices.contains(tag)) return false
    val entries = notices.all
    val editor = notices.edit()
    if (entries.size >= 256) {
      entries.minByOrNull { kotlin.math.abs(it.value as? Long ?: 0L) }?.let { editor.remove(it.key) }
    }
    editor.putLong(tag, System.currentTimeMillis()).commit()
  }
  fun claimExchange(tag: String, owner: String, binding: String): Boolean = synchronized(lock) {
    if (!accepts("captain", binding) || owner != prefs.getString("account_id", "") ||
        !exchangeTag.matches(tag) || notices.getLong(tag, 0L) <= 0L) return false
    // A negative timestamp prevents both repeated taps and a second FCM delivery.
    notices.edit().putLong(tag, -System.currentTimeMillis()).commit()
  }
  fun received() { prefs.edit().putLong("last_received_at", System.currentTimeMillis()).apply() }
  fun tokenChanged(token: String) { prefs.edit().putString("token", token).commit(); enqueue() }
  private fun enqueue() {
    if (schedule != null) { schedule.invoke(); return }
    WorkManager.getInstance(context).enqueueUniqueWork("native-push-sync", ExistingWorkPolicy.APPEND_OR_REPLACE,
      OneTimeWorkRequestBuilder<CaptainPushSyncWorker>()
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS).build())
  }
  fun sync(): Boolean = synchronized(networkLock) {
    val s = state()
    if ((s["id"] as String).isEmpty() || (s["secret"] as String).isEmpty()) return true
    val remove = s["pendingUnbind"] == true
    if (!remove && (s["token"] as String).isEmpty()) return true
    val conn = URL(BuildConfig.SUPABASE_URL + "/functions/v1/native-device").openConnection() as HttpURLConnection
    try {
      conn.requestMethod = "POST"; conn.connectTimeout = 10000; conn.readTimeout = 10000
      conn.setRequestProperty("Content-Type", "application/json")
      conn.setRequestProperty("apikey", BuildConfig.SUPABASE_ANON_KEY)
      conn.doOutput = true
      val body = JSONObject().put("action", if (remove) "unbind" else "sync")
        .put("installation_id", s["id"]).put("secret", s["secret"])
        .put("app_scope", "captain").put("fcm_token", s["token"])
      conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
      if (conn.responseCode !in 200..299) return false
      val result = conn.inputStream.bufferedReader().use { JSONObject(it.readText().take(65536)) }
      synchronized(lock) {
        if (prefs.getLong("generation", 0) != s["generation"]) return false
        if (remove) prefs.edit().putBoolean("pending_unbind", false).commit()
        else if (!result.optBoolean("saved")) prefs.edit().remove("binding_id").remove("account_id").commit()
      }
      true
    } finally { conn.disconnect() }
  }
  companion object {
    private val lock = Any()
    private val networkLock = Any()
    private const val UUID = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"
    val exchangeTag = Regex("exchange:($UUID):($UUID)")
  }
}

class CaptainPushSyncWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result = try {
    if (CaptainPushStore(applicationContext).sync()) Result.success() else Result.retry()
  } catch (problem: Exception) { net.naturecare.diagnostics.NativeDiagnostics.capture(problem,"push.worker"); Result.retry() }
}
