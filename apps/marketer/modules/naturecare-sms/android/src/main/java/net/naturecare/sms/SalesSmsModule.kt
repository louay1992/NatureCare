package net.naturecare.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import com.google.android.gms.auth.api.phone.SmsRetriever
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Status
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Register only for Google Play services' protected broadcast. No inbox permission, persistence or raw SMS on JS.
class SalesSmsModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var stop: (() -> Unit)? = null
  private var current = 0

  override fun definition() = ModuleDefinition {
    Name("SalesSms")
    Events("onSalesCode")
    AsyncFunction("start") { request: Int, promise: Promise ->
      main.post {
        stop?.invoke()
        val context = appContext.reactContext?.applicationContext
        if (context == null) promise.resolve(false)
        else listen(context, request, promise)
      }
      Unit
    }
    Function("cancel") { request: Int ->
      main.post { if (current == request) stop?.invoke() }
      Unit
    }
    OnDestroy { main.post { stop?.invoke() } }
  }

  private fun listen(context: Context, request: Int, promise: Promise) {
    current = request
    val timeout = Runnable { if (current == request) stop?.invoke() }
    val receiver = object : BroadcastReceiver() {
      @Suppress("DEPRECATION")
      override fun onReceive(c: Context, intent: Intent) {
        if (current != request || intent.action != SmsRetriever.SMS_RETRIEVED_ACTION) return
        val status = intent.extras?.get(SmsRetriever.EXTRA_STATUS) as? Status ?: return
        stop?.invoke()
        if (status.statusCode != CommonStatusCodes.SUCCESS) return
        val sms = intent.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE) ?: return
        if (!sms.contains("NatureCare")) return
        val code = Regex("""(?<![0-9])[0-9]{6}(?![0-9])""").find(sms)?.value ?: return
        sendEvent("onSalesCode", mapOf("request" to request, "code" to code))
      }
    }
    try {
      ContextCompat.registerReceiver(context, receiver, IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION),
        SmsRetriever.SEND_PERMISSION, main, ContextCompat.RECEIVER_EXPORTED)
      stop = {
        main.removeCallbacks(timeout)
        runCatching { context.unregisterReceiver(receiver) }
        current = 0
        stop = null
      }
      main.postDelayed(timeout, 300_000L)
      SmsRetriever.getClient(context).startSmsRetriever().addOnCompleteListener { result ->
        if (!result.isSuccessful && current == request) stop?.invoke()
        promise.resolve(result.isSuccessful && current == request)
      }
    } catch (_: Exception) {
      stop?.invoke()
      promise.resolve(false)
    }
  }
}
