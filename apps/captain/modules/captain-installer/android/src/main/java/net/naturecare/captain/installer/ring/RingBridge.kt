package net.naturecare.captain.installer.ring

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.AppOpsManager
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import net.naturecare.captain.installer.CaptainPushStore
import kotlin.math.roundToInt

/**
 * The ring as the open app sees it: what its card says, his choices, whether this phone will ring, and the page of the phone that mends it.
 * Everything here belongs to the main thread, like [Ringer].
 */
class RingBridge(private val context: Context, private val ringer: Ringer = Ringer.get(context)) {
  private val main = Handler(Looper.getMainLooper())
  private val notices = RingNotices(context)
  private val system = context.getSystemService(NotificationManager::class.java)
  private val audio = context.getSystemService(AudioManager::class.java)

  // The offer ---------------------------------------------------------------------------------------------------------------------

  /** The offer he sees, or null. Times are lengths and not moments: the clock of the app and the one of the phone need not agree. */
  fun state(): Map<String, Any?>? {
    val ring = ringer.desk.front ?: return if (ringer.trying) mapOf("soon" to true) else null
    val offer = ring.offer
    fun words(hide: Boolean) = RingWords.card(ring, hide, inside = true).let { mapOf("title" to it.title, "text" to it.text) }
    return mapOf("key" to ring.key, "order" to offer.order, "trial" to offer.trial, "area" to offer.area, "number" to offer.number,
      "stage" to ring.stage.name.lowercase(), "ask" to ring.ask?.name?.lowercase(), "answer" to ring.answer?.name?.lowercase(), "checks" to ring.checks,
      "left" to (ring.end - SystemClock.elapsedRealtime()).toDouble(), "span" to (ring.end - ring.at).toDouble(),
      "plain" to words(true), "full" to words(false))
  }
  private fun answerOf(word: String?) = Answer.entries.find { it.name.lowercase() == word }
  fun ask(key: String, answer: String?) = ringer.ask(key, answerOf(answer))
  fun answer(key: String, answer: String) { answerOf(answer)?.let { ringer.answer(key, it) } }

  /** A page of the app takes his answer to the server by itself. */
  fun carry(order: String, begins: Boolean) = ringer.carry(order.takeIf { begins })

  // His choices -------------------------------------------------------------------------------------------------------------------

  fun choices(): Map<String, Any> = ringer.store.run { mapOf("tone" to tone.id, "loud" to overSilent, "shake" to shake, "tried" to triedAt.toDouble()) }
  fun choose(change: Map<String, Any?>) = ringer.store.run {
    Tone.entries.find { it.id == change["tone"] }?.let { tone = it }
    (change["loud"] as? Boolean)?.let { overSilent = it }
    (change["shake"] as? Boolean)?.let { shake = it }
  }
  fun look(letters: Double, still: Boolean, plain: Boolean) = ringer.store.let { it.letters = letters.toFloat(); it.still = still; it.plain = plain }

  private val sample = RingSound(context)
  private val hush = Runnable { sample.stop() }
  val heard get() = sample.voice.sounds
  /** One turn or two of a tone, at its full strength and as loud as the ring will be. */
  fun hear(id: String) {
    quiet()
    if (ringer.desk.front?.stage == Stage.RINGS) return
    sample.start(Tone.of(id), ringer.store.overSilent, ringer.store.shake, age = RingSound.GROWS)
    main.postDelayed(hush, HEARD)
  }
  fun quiet() { main.removeCallbacks(hush); sample.stop() }

  fun tryOut(delay: Double): Boolean { quiet(); return ringer.tryOut(delay.toLong()) }
  fun stopTrial() = ringer.stopTrial()

  // Is this phone ready? ------------------------------------------------------------------------------------------------------------

  /**
   * [notices]: "on", or what keeps every ring away: "off", "channel" when he switched the ring alone off, "unbound" when this phone is not tied to
   * his account. [page]: the whole page may stand over the lock. [free]: the battery does not hold the app back. [volume]: of the alarms, 0 to 1.
   * [hush]: the phone is in total silence now. [start]: a phone whose maker stops closed apps, and does not tell whether it stops this one.
   */
  fun ready(): Map<String, Any> = mapOf(
    "notices" to when {
      !notices.allowed -> "off"
      !notices.ready -> "channel"
      CaptainPushStore(context).state()["binding"] == "" -> "unbound"
      else -> "on"
    },
    "page" to (notices.fullScreen && overLock),
    "free" to (saves && !restricted),
    "volume" to audio.getStreamVolume(AudioManager.STREAM_ALARM).toDouble() / audio.getStreamMaxVolume(AudioManager.STREAM_ALARM).coerceAtLeast(1),
    "hush" to (system.currentInterruptionFilter == NotificationManager.INTERRUPTION_FILTER_NONE),
    "start" to (starters() != null),
  )
  private val saves get() = context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)
  private val restricted get() = Build.VERSION.SDK_INT >= 28 && context.getSystemService(ActivityManager::class.java).isBackgroundRestricted
  private val maker get() = Build.MANUFACTURER.lowercase()

  /** Xiaomi has two permissions of its own for a page over the lock. It hides them, so where they cannot be read nothing is claimed. */
  private val overLock get() = !xiaomi || (allows(SHOWS_ON_LOCK) && allows(OPENS_FROM_BEHIND))
  private val xiaomi get() = maker in XIAOMI
  @SuppressLint("DiscouragedPrivateApi")
  private fun allows(op: Int) = try {
    val check = AppOpsManager::class.java.getMethod("checkOpNoThrow", Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, String::class.java)
    check.invoke(context.getSystemService(AppOpsManager::class.java), op, Process.myUid(), context.packageName) == AppOpsManager.MODE_ALLOWED
  } catch (_: ReflectiveOperationException) { true } catch (_: RuntimeException) { true }

  /** Opens the page where he mends [what], through [open]; the settings of this app when the phone has no such page. */
  fun fix(what: String, open: (Intent) -> Unit): Boolean {
    if (what == "volume") return raise()
    val here = Uri.fromParts("package", context.packageName, null)
    val pages = when (what) {
      "notices" -> if (Build.VERSION.SDK_INT < 26) emptyList() else if (notices.allowed)
        listOf(Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName).putExtra(Settings.EXTRA_CHANNEL_ID, RingNotices.CHANNEL))
        else listOf(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
      "page" -> if (xiaomi && !overLock) listOf(Intent("miui.intent.action.APP_PERM_EDITOR").putExtra("extra_pkgname", context.packageName))
        else if (Build.VERSION.SDK_INT >= 34) listOf(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, here)) else emptyList()
      "free" -> if (saves) emptyList() else @SuppressLint("BatteryLife") listOf(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, here))
      "start" -> starters().orEmpty()
      else -> return false
    }
    for (page in pages + Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, here)) {
      try { open(page); return true } catch (_: ActivityNotFoundException) { } catch (_: SecurityException) { }
    }
    return false
  }
  private fun raise(): Boolean = try {
    val most = audio.getStreamMaxVolume(AudioManager.STREAM_ALARM)
    audio.setStreamVolume(AudioManager.STREAM_ALARM, (most * 0.85).roundToInt().coerceAtLeast(1), AudioManager.FLAG_SHOW_UI); true
  } catch (_: SecurityException) { false }

  /** Makers whose phones stop a closed app until the captain allows it to start by itself, and where each of them keeps that switch. */
  private fun starters(): List<Intent>? {
    fun at(app: String, page: String) = Intent().setComponent(ComponentName(app, page))
    return when (maker) {
      in XIAOMI -> listOf(Intent("miui.intent.action.OP_AUTO_START").addCategory(Intent.CATEGORY_DEFAULT), at("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"))
      "huawei" -> listOf(at("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"), at("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"))
      "honor" -> listOf(at("com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"), at("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"))
      "oppo", "realme", "oneplus" -> listOf(at("com.oplus.battery", "com.oplus.startupapp.view.StartupAppListActivity"), at("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"))
      "vivo", "iqoo" -> listOf(at("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"))
      "tecno", "tecno mobile limited", "infinix", "infinix mobility limited", "itel" -> listOf(at("com.transsion.phonemanager", "com.itel.autobootmanager.activity.AutoBootMgrActivity"))
      else -> null
    }
  }

  private companion object {
    const val HEARD = 2600L
    val XIAOMI = setOf("xiaomi", "redmi", "poco")
    const val SHOWS_ON_LOCK = 10020
    const val OPENS_FROM_BEHIND = 10021
  }
}
