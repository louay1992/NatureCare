package net.naturecare.captain.installer.ring

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.service.notification.StatusBarNotification
import android.text.SpannableString
import android.text.style.ForegroundColorSpan
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import net.naturecare.captain.installer.BuildConfig
import net.naturecare.captain.installer.CaptainPushService
import net.naturecare.captain.installer.R

/** The phone's own card with our words and our green: over another app, on the lock screen, and what is left when the offer has ended. */
class RingNotices(private val context: Context) {
  private val system = context.getSystemService(NotificationManager::class.java)
  private val icon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName).takeIf { it != 0 } ?: context.applicationInfo.icon

  /** How the card is shown now. [inside]: the app shows the offer itself. [seen]: the page over the lock does. [alone]: no service keeps the app
   *  alive. [loud]: so the phone itself makes the sound. [again]: it was silent, and has to be noticed from here on. */
  data class Way(val inside: Boolean = false, val seen: Boolean = false, val alone: Boolean = false, val loud: Boolean = false, val again: Boolean = false,
    val hide: Boolean = true)

  private fun prepare(loud: Boolean) {
    if (Build.VERSION.SDK_INT < 26) return
    // The service makes the sound itself, so the channel has none. Asked for again, a channel keeps what the captain chose for it.
    system.createNotificationChannel(NotificationChannel(CHANNEL, "رنين الطلب السريع", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "يرن دقيقة كاملة حتى تقبل أو تعتذر"
      setSound(null, null); enableVibration(false); lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    })
    if (loud) system.createNotificationChannel(NotificationChannel(LOUD, "رنين الطلب السريع من الهاتف", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "يُستعمل حين لا يسمح الهاتف للتطبيق أن يرن بنفسه"
      setSound(tone, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
      vibrationPattern = Tone.BLOOM.buzz.toLongArray(); enableVibration(true); lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    })
  }
  private val tone: Uri = Uri.parse("${ContentResolver.SCHEME_ANDROID_RESOURCE}://${context.packageName}/raw/${context.resources.getResourceEntryName(R.raw.nc_ring_bloom)}")

  /** Whether the phone shows the captain anything at all. */
  val allowed get() = NotificationManagerCompat.from(context).areNotificationsEnabled()
  /** Whether it shows him the ring: he may have switched that alone off in the settings of the phone. */
  val ready: Boolean get() { prepare(false); return allowed && (Build.VERSION.SDK_INT < 26 || system.getNotificationChannel(CHANNEL).importance != NotificationManager.IMPORTANCE_NONE) }
  /** Whether the phone's own ringing notice makes a sound: he may have switched that one off too. */
  val audible: Boolean get() { prepare(true); return Build.VERSION.SDK_INT < 26 || system.getNotificationChannel(LOUD).importance >= NotificationManager.IMPORTANCE_DEFAULT }
  val fullScreen get() = Build.VERSION.SDK_INT < 34 || system.canUseFullScreenIntent()

  /** Each offer has a notice of its own: a phone lights up, or shows a card over an app, only for a notice it has not shown before. */
  fun id(key: String) = CARD or (key.hashCode() and 0xFFF)
  /** The card that stands on the phone now: whoever showed it may be a process of this app that has ended since. */
  val standing: StatusBarNotification? get() = try { system.activeNotifications.find { it.id shr 16 == CARD shr 16 } } catch (_: RuntimeException) { null }
  private fun resultId(order: String) = 0x4E440000 or (order.hashCode() and 0xFFFF)

  private fun touch(action: String, key: String): PendingIntent = PendingIntent.getBroadcast(context, 0,
    Intent(context, RingReceiver::class.java).setAction(action).setData(Uri.fromParts("ring", key, null)).addFlags(Intent.FLAG_RECEIVER_FOREGROUND), FLAGS)
  private fun page(action: String, key: String): PendingIntent = PendingIntent.getActivity(context, 0, RingActivity.intent(context, action, key), FLAGS)
  /** The order itself, in the app. */
  fun order(order: String): Intent? = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
    val captain = Uri.parse(BuildConfig.APP_ORIGIN).buildUpon().path("/captain")
    action = Intent.ACTION_VIEW; data = (if (order == TRIAL) captain else captain.appendQueryParameter("order", order)).build()
    addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
  }
  private fun orderPage(order: String) = order(order)?.let { PendingIntent.getActivity(context, resultId(order), it, FLAGS) }

  private fun button(words: String, colour: Int, intent: PendingIntent): NotificationCompat.Action {
    // Next to a full-screen intent a phone draws its buttons filled, and takes their colour from the colour of the whole word.
    val painted = SpannableString(words).apply { setSpan(ForegroundColorSpan(colour), 0, length, 0) }
    return NotificationCompat.Action.Builder(0, painted, intent).setShowsUserInterface(false).setAuthenticationRequired(false).build()
  }
  private fun buttons(ring: Ring): List<NotificationCompat.Action> {
    val key = ring.key
    val yes = { words: String -> button(words, IVORY, touch(ACCEPT, key)) }
    val back = { colour: Int -> button("رجوع", colour, touch(BACK, key)) }
    return when {
      ring.stage == Stage.UNKNOWN && ring.checks -> emptyList()
      ring.stage == Stage.UNKNOWN -> listOf(button("تحقّق من النتيجة", IVORY, touch(CHECK, key)))
      ring.stage == Stage.TAKEN && !ring.offer.trial -> listOfNotNull(orderPage(ring.offer.order)?.let { button("افتح الطلب", IVORY, it) }, button("لاحقاً", QUIET, touch(LATER, key)))
      ring.stage == Stage.REFUSED -> listOfNotNull(orderPage(ring.offer.order)?.let { button("افتح التطبيق", IVORY, it) })
      !ring.stage.answerable -> emptyList()
      ring.ask == Answer.DECLINE -> listOf(button("نعم، أعتذر", QUIET, touch(DECLINE, key)), back(IVORY))
      ring.ask == Answer.ACCEPT -> listOf(yes("نعم، أقبله"), back(QUIET))
      else -> listOf(yes("أقبل الطلب"), button("أعتذر عنه", QUIET, touch(ASK, key)))
    }
  }

  private fun base(channel: String, title: String, text: String) = NotificationCompat.Builder(context, channel).setSmallIcon(icon)
    .setContentTitle(title).setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text)).setColor(GREEN)

  fun card(ring: Ring, way: Way): Notification {
    prepare(way.loud)
    val words = RingWords.card(ring, way.hide)
    val waits = !ring.stage.ended && ring.stage != Stage.UNKNOWN
    val all = buttons(ring)
    fun NotificationCompat.Builder.common() = apply {
      setColorized(true).setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_MAX)
      setOngoing(true).setAutoCancel(false).setGroup(CHANNEL).setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      setShowWhen(waits)
      if (waits) setUsesChronometer(true).setChronometerCountDown(true).setWhen(System.currentTimeMillis() + ring.end - SystemClock.elapsedRealtime())
      all.forEach(::addAction)
    }
    val card = base(if (way.loud) LOUD else CHANNEL, words.title, words.text).common().setTicker(words.title)
      .setContentIntent(page(RingActivity.OPEN, ring.key)).setDeleteIntent(touch(SWEPT, ring.key))
      // Posted again as one that was heard already, a notice that rings falls silent (Android's NotificationAttentionHelper).
      .setOnlyAlertOnce(!way.again && !way.loud)
    if (way.hide) card.setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
    else {
      val open = RingWords.card(ring, true)
      card.setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(base(CHANNEL, open.title, open.text).common().build())
    }
    // Over a locked phone this opens the page, and over another app it keeps the card in sight until he answers. A quiet offer has neither.
    if (!way.inside && ring.stage != Stage.WAITS) card.setFullScreenIntent(page(RingActivity.RING, ring.key), true)
    // What he sees already needs no card over it.
    if ((way.inside || way.seen) && !way.loud) card.setSilent(true)
    if (way.loud && Build.VERSION.SDK_INT < 26) @Suppress("DEPRECATION") card.setSound(tone, android.media.AudioManager.STREAM_ALARM).setVibrate(Tone.BLOOM.buzz.toLongArray())
    // Without the service the app may be frozen when this card has to change, so the phone itself takes it away then. That wakes the app, and
    // what comes next takes its place.
    if (way.alone) ring.turns?.let { card.setTimeoutAfter((it - SystemClock.elapsedRealtime()).coerceAtLeast(1)) }
    return card.build().apply { if (way.loud) flags = flags or Notification.FLAG_INSISTENT }
  }

  /** While he locks the phone to try the ring. */
  fun soon(): Notification {
    prepare(false)
    return base(CHANNEL, "تجربة الرنين تبدأ بعد ثوانٍ", "أقفل هاتفك الآن، وانتظر الرنين.").setSilent(true).setOngoing(true)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE).build()
  }

  /** For a service whose offer ended while it was being started: the phone wants a card, and takes it back before he sees it. */
  fun nothing(): Notification { prepare(false); return base(CHANNEL, "انتهى الطلب السريع", "").setSilent(true).build() }

  fun show(id: Int, notice: Notification) { try { NotificationManagerCompat.from(context).notify(id, notice) } catch (_: SecurityException) { } }
  fun hide(id: Int) = NotificationManagerCompat.from(context).cancel(id)

  /** What stays when the offer has ended: an ordinary notice, without a sound. */
  fun leave(ring: Ring) {
    val words = RingWords.notice(ring) ?: return
    val open = orderPage(if (ring.stage == Stage.TAKEN) ring.offer.order else TRIAL)
    plain(ring.offer.order, words.title, words.text, open) { setSilent(true) }
  }
  fun read(order: String) = hide(resultId(order))

  /** The ring is switched off in the settings of the phone, and the other notices are not. */
  fun ordinary(offer: RingOffer) = plain(offer.order, RingWords.page(Ring(offer), true).title,
    "اقبله قبل ${RingWords.at(System.currentTimeMillis() + offer.end - SystemClock.elapsedRealtime())}. افتح التطبيق لتجيب", orderPage(offer.order)) {
    setPriority(NotificationCompat.PRIORITY_HIGH).setTimeoutAfter((offer.end - SystemClock.elapsedRealtime()).coerceAtLeast(1000))
  }
  private fun plain(order: String, title: String, text: String, open: PendingIntent?, more: NotificationCompat.Builder.() -> Unit) {
    CaptainPushService.channel(context)
    show(resultId(order), base(CaptainPushService.CHANNEL, title, text).setAutoCancel(true).setContentIntent(open)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).apply(more).build())
  }

  companion object {
    private const val CARD = 0x4E430000
    /** The phone lets an app sound once a second: a notice that comes sooner stays mute, and one that rings already falls silent. */
    private const val PAUSE = 1_500L
    /** When a notice of the app last made the phone sound. */
    @Volatile internal var last = -PAUSE
    fun sounded() { last = SystemClock.elapsedRealtime() }
    /** How long a notice has to wait before the phone lets it be heard. */
    fun pause(now: Long) = (last + PAUSE - now).takeIf { it in 1..PAUSE } ?: 0L
    const val CHANNEL = "express_ring"
    const val LOUD = "express_ring_phone"
    const val TRIAL = "trial"
    private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    private const val GREEN = 0xFF0D4A27.toInt()
    private const val IVORY = 0xFFFFFEF7.toInt()
    private const val QUIET = 0xFF36694C.toInt()
    const val ACCEPT = "accept"; const val ASK = "ask"; const val DECLINE = "decline"; const val BACK = "back"
    const val CHECK = "check"; const val LATER = "later"; const val SWEPT = "swept"; const val WAKE = "wake"
  }
}
