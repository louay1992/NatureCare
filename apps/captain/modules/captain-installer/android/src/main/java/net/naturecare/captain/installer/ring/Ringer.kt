package net.naturecare.captain.installer.ring

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.content.ContextCompat
import net.naturecare.captain.installer.CaptainPushService
import net.naturecare.captain.installer.CaptainPushStore
import net.naturecare.diagnostics.NativeDiagnostics
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.abs

/**
 * The ring of a fast order in this app's process. [desk] knows where every offer stands, and everything the captain sees and hears is made
 * from it in one place, [sync]: the service, the card, the sound, the wake of the phone and the alarm for the next change. So a touch on
 * the card, on the page over the lock or inside the app does the same thing, and none of them can leave a sound behind.
 *
 * All of it lives on the main thread. Only what is said to the server happens elsewhere.
 */
class Ringer(context: Context, private val server: RingServer = RingServer(), private val line: Executor = Executors.newCachedThreadPool()) {
  private val app = context.applicationContext
  private val main = Handler(Looper.getMainLooper())
  private val notices = RingNotices(app)
  private val alarms = app.getSystemService(AlarmManager::class.java)
  private val power = app.getSystemService(PowerManager::class.java)
  private val wake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "NatureCare:ring").apply { setReferenceCounted(false) }
  val store = RingStore(app)
  val sound = RingSound(app)
  val desk = RingDesk().also(store::recall)
  /** Told after every change: the page and the app draw what [desk] holds. */
  val watchers = CopyOnWriteArraySet<() -> Unit>()

  /** The app is before his eyes and shows the offer itself, so the phone's own card stays back. */
  var inside = false
    set(value) { if (field != value) { field = value; refused = false; sync(again = !value) } }
  /** The page over the lock screen is before his eyes. */
  var page = false
  internal var starter: () -> Unit = { ContextCompat.startForegroundService(app, Intent(app, RingService::class.java)) }
  private var service: RingService? = null
  private var called = false
  /** The phone did not let the service start, so its own notice rings in its place. */
  private var refused = false
  /** A trial that waits until he has locked the phone. */
  private var trial: Runnable? = null
  private var shown: Int? = null
  private var look: Any? = null
  /** The end that the card counts down to. */
  private var ends = 0L
  /** The phone's own notice rings now, in the place of the service. */
  private var loud = false
  private var awake: Any? = null
  private var alarm: Long? = null
  /** The offers whose end he was told, and the one the server knows to ring. */
  private val told = mutableSetOf<String>()
  private var reported: String? = null
  /** Orders that are his, as long as the card itself says so: their notice comes when the card goes. */
  private val owed = mutableMapOf<String, Ring>()

  private val now get() = SystemClock.elapsedRealtime()
  private val hide get() = CaptainPushService.hideAmounts(app)
  private fun phone() = CaptainPushStore(app).state().let { Phone(it["id"] as String, it["secret"] as String, it["binding"] as String) }
  /** His answer is on its way, and no service keeps this process alive for it. */
  val alone get() = service == null && desk.rings.any { it.stage == Stage.SENDS }

  // What happens to it --------------------------------------------------------------------------------------------------

  /** A message of the server, on whatever thread it came. It returns when the phone has begun to ring. */
  fun hear(data: Map<String, String>) = onMain {
    if (data["kind"] == END) {
      val order = data["order_id"].orEmpty()
      if (desk.rings.none { it.offer.order == order }) notices.read(order)
      desk.end(order, data["until"]?.toLongOrNull(), data["why"].orEmpty(), now)
      sync()
      return@onMain
    }
    val offer = RingOffer.read(data, System.currentTimeMillis(), now) ?: return@onMain
    // What he cannot see does not ring, and is never said to have rung.
    if (!inside && !notices.allowed) return@onMain
    if (!inside && !notices.ready) { notices.ordinary(offer); return@onMain }
    if (!desk.arrive(offer, now)) return@onMain
    notices.read(offer.order)
    endTrial(); refused = false
    sync()
  }

  fun ask(key: String, answer: Answer?) { touched(); desk.ask(key, answer, now); sync() }

  fun answer(key: String, answer: Answer) {
    touched()
    val said = desk.answer(key, answer, now)
    sync()
    if (said) desk.find(key)?.let { say(it, answer, now, false) }
  }

  /** How did it end? Asked by him, or by the phone itself. */
  fun check(key: String) {
    touched()
    val asks = desk.check(key, now)
    sync()
    val ring = desk.find(key)?.takeIf { asks } ?: return
    val began = now
    // «نتحقق الآن» stays long enough to be read, also when the phone knows at once that it has no network.
    tell(ring.offer, null) { main.postDelayed({ desk.reply(key, null, it, now); sync() }, if (it is Reply.Stands) 0 else (began + LOOKS - now).coerceAtLeast(0)) }
  }

  /** The app has the answer: he gave it there, or its list no longer holds the offer. */
  fun settle(order: String, state: String) { carried = null; desk.end(order, null, state, now); sync() }
  /** The order whose answer a page of the app takes to the server itself. It is silent meanwhile, though never for longer than such an answer lasts. */
  private var carried: String? = null
  private val dropped = Runnable { carry(null) }
  fun carry(order: String?) {
    main.removeCallbacks(dropped)
    val before = carried; carried = order
    if (order != null) main.postDelayed(dropped, CARRIED)
    sync()
    // It ended without a word of the server. The answer may have arrived all the same, and the server does not tell that to the phone that gave it.
    if (order == null) desk.rings.find { it.offer.order == before }?.let { report(it.key, 0) }
  }
  fun dismiss(key: String) { desk.dismiss(key); sync() }
  /** He went on to the order itself. */
  fun opened(key: String) { owed -= key; notices.read(key.substringBefore('@')); dismiss(key) }
  /** He swept the card away, or the phone took it away at its time. Only his answer ends an offer, so what stands now is shown again, and after
   *  either the phone lets the service start. */
  fun swept() { refused = false; look = null; shown = null; sync() }
  /** His hand is on the page of this offer. */
  fun touch(key: String) = desk.touch(key, now)
  /** He opened the phone, or folded the page: the card shows itself once more over what he opened. */
  fun nudge() { if (!inside && !page && desk.front?.stage == Stage.RINGS) sync(again = true) }
  /** The page is out of sight. That happens for a moment also while a dark phone opens it, and a phone that he switches dark keeps it: only what
   *  he opened over it makes the card show itself. */
  fun away() { main.postDelayed({ if (power.isInteractive) nudge() }, AWAY) }
  /** The page is before his eyes. An app that is seen may start its service, so the ring is taken over from the phone's own notice. */
  fun stands() { if (refused) { refused = false; sync() } }
  /** The clock has come to a change, or the process has come back. */
  fun wake() = sync()
  /** He signed out. */
  fun clear() { endTrial(); desk.clear(); told.clear(); owed.clear(); reported = null; sync() }

  /** A ring without an order behind it. It waits [delay] so that he can lock the phone first. */
  fun tryOut(delay: Long): Boolean {
    if (!notices.ready || desk.rings.any { !it.stage.ended && !it.offer.trial }) return false
    endTrial(); desk.rings.filter { it.offer.trial }.forEach { desk.drop(it.key) }
    refused = false
    trial = Runnable {
      trial = null
      val wall = System.currentTimeMillis()
      desk.arrive(RingOffer(RingNotices.TRIAL, wall + RingDesk.MINUTE, wall + 10 * RingDesk.MINUTE, "", "", 0, 0, 2.0, 0, 0, now - wall, true), now)
      sync()
    }.also { main.postDelayed(it, delay) }
    wake.acquire(delay + 2000)
    sync()
    return true
  }
  /** He has not locked the phone yet, or has seen enough of it. */
  fun stopTrial() { endTrial(); desk.rings.filter { it.offer.trial }.forEach { desk.drop(it.key) }; sync() }
  val trying get() = trial != null
  private fun endTrial() { trial?.let(main::removeCallbacks); trial = null }

  /** What he listens to on the page of his choices: a tone's first turn or two, at its full strength and as loud as the ring will be. */
  val sample = RingSound(app)
  private val hush = Runnable { sample.stop() }
  fun sample(tone: Tone) {
    quiet()
    if (desk.front?.stage == Stage.RINGS) return
    sample.start(tone, store.overSilent, store.shake, age = RingSound.GROWS)
    main.postDelayed(hush, HEARD)
  }
  fun quiet() { main.removeCallbacks(hush); sample.stop() }

  /** Keeps a touch of the card open while [alone], and no longer: the next touch waits for it, and so does the message that takes the offer back. The
   *  phone takes an app for dead that keeps one for ten seconds, with the app's own start counted. */
  internal fun hold(end: () -> Unit) { held += end; main.postDelayed({ if (held.remove(end)) end() }, HOLD) }
  private val held = mutableListOf<() -> Unit>()
  private fun release() { if (held.isNotEmpty() && !alone) held.toList().also { held.clear() }.forEach { it() } }

  /** A touch lets an app that was refused before start its service. */
  private fun touched() { refused = false }

  // What he sees and hears of it ------------------------------------------------------------------------------------------

  private val turn = Runnable { sync() }

  private fun sync(again: Boolean = false): Unit = guarded("ring.sync") {
    val asked = desk.rings.filter { it.stage == Stage.UNKNOWN }
    desk.rings.filter { it.stage == Stage.TAKEN && told.add(it.key) }.forEach { owed[it.key] = it }
    desk.tick(now)
    val front = desk.front
    // Silence comes first: nothing below may hold it back.
    val rings = front?.stage == Stage.RINGS && front.offer.order != carried
    if (!rings) sound.stop()
    asked.filter { it !in desk.rings }.forEach(notices::leave)
    // What ended before his eyes in the app needs no notice.
    desk.rings.filter { it.stage.ended && told.add(it.key) }.forEach { if (!inside) notices.leave(it) }
    if (inside) owed.clear()
    else owed.values.filter { it !== front || it !in desk.rings }.forEach { owed -= it.key; notices.leave(it) }
    serve()
    draw(front, again)
    // The phone has one motor for both, so the tone he listened to has to end before the ring begins.
    if (rings) quiet()
    if (rings && service != null) sound.start(store.tone, store.overSilent, store.shake, age = now - front.since)
    if (front?.stage == Stage.RINGS && !front.offer.trial && shown != null && reported != front.key) { reported = front.key; report(front.key, 0) }
    keepAwake(front)
    val next = desk.nextChange(now)
    main.removeCallbacks(turn)
    if (next != null) main.postDelayed(turn, (next - now).coerceAtLeast(1))
    setAlarm(next)
    store.keep(desk)
    watchers.forEach { it() }
    release()
  }

  /** The service is there as long as an offer is, so that the phone keeps the app alive and lets it sound. */
  private fun serve() {
    if (desk.rings.isEmpty() && trial == null) { called = false; return finish() }
    if (service != null || called || refused) return
    try { called = true; starter() } catch (problem: RuntimeException) {
      called = false; refused = true
      NativeDiagnostics.capture(problem, "ring.service")
    }
    if (called) main.postDelayed(late, 6000)
  }
  private val late = Runnable { if (called && service == null) { called = false; refused = true; sync() } }
  private fun finish() { service?.also { service = null }?.finish(notices.id(SOON), notices::nothing) }

  /** The system has started the service, and wants to see its card at once. */
  internal fun serve(started: RingService) {
    main.removeCallbacks(late)
    called = false; refused = false; service = started; look = null
    sync()
  }
  internal fun left(ended: RingService) { if (service === ended) { service = null; sync() } }

  private val later = Runnable { look = null; sync() }

  private fun draw(front: Ring?, again: Boolean) {
    if (front == null && trial == null) { shown?.let(notices::hide); shown = null; look = null; loud = false; return }
    // It is on its way, and brings the card with it. What the phone itself rings goes on until then, but not after his answer.
    if (service == null && !refused && !(loud && front?.stage != Stage.RINGS)) return
    val rings = service == null && front?.stage == Stage.RINGS && sound.heard(store.overSilent) && notices.audible
    val way = RingNotices.Way(inside, seen = page, alone = service == null, loud = rings, again = again, hide = hide)
    // A phone lights up, or shows a card over an app, only for a notice it has not shown before: the one that stayed back is another one.
    val id = (if (front == null) notices.id(SOON) else notices.id(front.key)) or (if (inside) INSIDE else 0)
    val look = front?.run { listOf(id, stage, ask, checks, missed, RingWords.card(this, way.hide), way.inside, way.alone, way.loud, way.hide) } ?: listOf(id)
    // The server's clock may put the time right that the card counts down. A notice that rings is not disturbed for that.
    if (look == this.look && !again && (front == null || rings || abs(front.end - ends) < 1000)) return
    // Too soon after its last sound the phone would silence it. What rings goes on as it is until then; what he has not seen yet is shown now, and
    // posted again to be heard.
    val wait = if (rings) RingNotices.pause(now) else 0
    main.removeCallbacks(later)
    if (wait > 0) { main.postDelayed(later, wait); if (loud && shown == id) return }
    val notice = if (front == null) notices.soon() else notices.card(front, way)
    if (service?.show(id, notice) == false) { finish(); refused = true; return draw(front, again) }
    if (service == null) notices.show(id, notice)
    if (rings && wait == 0L) RingNotices.sounded()
    if (front != null && (again || shown != id)) desk.comes(front.key, now)
    this.look = look; loud = rings; ends = front?.end ?: 0
    shown?.takeIf { it != id }?.let(notices::hide)
    shown = id
  }

  /** The phone stays awake while it rings and while his answer is on its way, and not a moment longer. */
  private fun keepAwake(front: Ring?) {
    val state = front?.let { listOf(it.key, it.stage) }
    if (state == awake) return
    awake = state
    when (front?.stage) {
      Stage.RINGS -> wake.acquire((minOf(front.since + RingDesk.MINUTE, front.end) - now).coerceAtLeast(0) + 5000)
      Stage.SENDS, Stage.UNKNOWN -> wake.acquire(25_000)
      else -> if (trial == null && wake.isHeld) wake.release()
    }
  }

  /** A sleeping phone keeps no other clock of ours. */
  private fun setAlarm(at: Long?) {
    if (at == alarm) return
    alarm = at
    val intent = PendingIntent.getBroadcast(app, 0, Intent(app, RingReceiver::class.java).setAction(RingNotices.WAKE), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    if (at == null) alarms.cancel(intent) else alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, intent)
  }

  // What is said to the server ----------------------------------------------------------------------------------------------

  private fun tell(offer: RingOffer, answer: Answer?, heard: (Reply) -> Unit) = line.execute {
    val reply = try { server.say(answer, offer, phone()) } catch (problem: RuntimeException) { NativeDiagnostics.capture(problem, "ring.answer"); Reply.Silent }
    main.post { heard(reply) }
  }

  /** His answer goes again by itself for a few seconds before he hears of a trouble. [lost]: one of the tries may have arrived. */
  private fun say(ring: Ring, answer: Answer, began: Long, lost: Boolean) {
    val key = ring.key
    if (ring.offer.trial) {
      store.triedAt = System.currentTimeMillis()
      main.postDelayed({ desk.reply(key, answer, Reply.Stands(if (answer == Answer.ACCEPT) "accepted" else "declined"), now); sync() }, 420)
      return
    }
    tell(ring.offer, answer) { reply ->
      val still = desk.find(key)?.takeIf { it.stage == Stage.SENDS && it.answer == answer } ?: return@tell
      val maybe = lost || reply == Reply.Silent
      val clear = reply is Reply.Stands || reply == Reply.Refused || (reply == Reply.NotRecorded && !maybe)
      val time = if (maybe) SILENT else NO_WAY
      if (!clear && now - began < time) main.postDelayed({ if (still.stage == Stage.SENDS) say(still, answer, began, maybe) }, AGAIN)
      else {
        desk.reply(key, answer, if (clear || !maybe) reply else Reply.Silent, now); sync()
        if (desk.find(key)?.stage == Stage.UNKNOWN) recheck(key, 0)
      }
    }
  }
  private fun recheck(key: String, n: Int) {
    main.postDelayed({
      val ring = desk.find(key)?.takeIf { it.stage == Stage.UNKNOWN } ?: return@postDelayed
      tell(ring.offer, null) {
        // While he looks himself, only his own look may tell him that no reply came.
        if (it is Reply.Stands || !ring.checks) { desk.reply(key, null, it, now); sync() }
        recheck(key, n + 1)
      }
    }, CHECKS[n.coerceAtMost(CHECKS.size - 1)])
  }

  /** The server learns that the phone rings, and says whether the offer is still his and what its clock shows. */
  private fun report(key: String, n: Int) {
    val ring = desk.find(key)?.takeIf { it.stage.answerable } ?: return
    tell(ring.offer, null) {
      if (it is Reply.Stands || it == Reply.Refused || n >= REPORTS.size) { desk.reply(key, null, it, now); sync() }
      else main.postDelayed({ report(key, n + 1) }, REPORTS[n])
    }
  }

  /** A new process. The phone may still ring the notice of the one before, and an offer whose answer was on its way then is asked about. */
  init {
    notices.standing?.let { shown = it.id; loud = it.notification.flags and Notification.FLAG_INSISTENT != 0 }
    desk.rings.filter { it.stage == Stage.UNKNOWN }.forEach { recheck(it.key, 0) }
  }

  private fun onMain(work: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) return guarded("ring.hear", work)
    val done = CountDownLatch(1)
    main.post { try { guarded("ring.hear", work) } finally { done.countDown() } }
    done.await(8, TimeUnit.SECONDS)
  }
  /** A fault in one part is reported and never ends the app: another offer may still ring. */
  private inline fun guarded(place: String, work: () -> Unit) {
    try { work() } catch (problem: RuntimeException) { NativeDiagnostics.capture(problem, place) }
  }

  companion object {
    const val OFFER = "express_ring"
    const val END = "express_ring_end"
    val KINDS = setOf(OFFER, END)
    private const val SOON = "soon"
    private const val CARRIED = 15_000L
    private const val INSIDE = 0x1000
    private const val LOOKS = 900L
    private const val HEARD = 2_600L
    private const val HOLD = 7_000L
    private const val AWAY = 600L
    internal const val AGAIN = 800L
    /** So long his answer looks for a way to the server: three tries of [RingServer] on a network that loses what is sent. */
    internal const val NO_WAY = 6_500L
    private const val SILENT = 12_000L
    private val CHECKS = listOf(3_000L, 5_000L, 12_000L, 25_000L, 45_000L, 120_000L)
    private val REPORTS = listOf(3_000L, 5_000L, 12_000L)

    @SuppressLint("StaticFieldLeak") // it holds the application's context
    internal var shared: Ringer? = null
    fun get(context: Context): Ringer = synchronized(this) { shared ?: Ringer(context).also { shared = it } }
    /** He signed out, or another captain signed in. It never waits: the one who calls may hold what the ring needs. */
    fun forget(context: Context) { val app = context.applicationContext; Handler(Looper.getMainLooper()).post { get(app).clear() } }
  }
}
