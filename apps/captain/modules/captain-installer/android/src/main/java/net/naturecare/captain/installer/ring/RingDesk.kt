package net.naturecare.captain.installer.ring

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** What he says to an offer. */
enum class Answer { ACCEPT, DECLINE }

/** Where an offer stands on this phone. [lingers] is how long its end stays on the phone before it leaves by itself. */
enum class Stage(val lingers: Long = 0) {
  /** Another one rings now, and this one is after it. */
  NEXT,
  RINGS,
  /** Its minute has passed without an answer. It is quiet, and can be answered until its time ends. */
  WAITS,
  /** His answer is on its way. */
  SENDS,
  /** The server did not record it. */
  FAILED,
  /** It never left the phone. */
  OFFLINE,
  /** It left the phone and no reply came: it may have been recorded. */
  UNKNOWN,
  TAKEN(9000), LEFT(2600), OVER(7000), GONE(7000), HELD(7000), REFUSED(7000);

  val ended get() = lingers > 0
  val answerable get() = this == RINGS || this == WAITS || this == FAILED || this == OFFLINE
}

/** What the server, or the way to it, said. */
sealed class Reply {
  /** How the offer stands: open, accepted, declined, over, held or gone. [now] is the server's clock between [asked] and [heard]. */
  data class Stands(val state: String, val now: Long? = null, val asked: Long = 0, val heard: Long = 0, val number: String? = null,
    val start: Long? = null, val next: String? = null) : Reply()
  data object NotRecorded : Reply()
  data object NotSent : Reply()
  data object Silent : Reply()
  /** This phone may no longer answer for him: he signed out, or his account changed. */
  data object Refused : Reply()
}

class Ring internal constructor(offer: RingOffer) {
  var offer = offer; internal set
  val key = offer.key
  val end get() = offer.end
  var stage = Stage.NEXT; internal set
  /** When it came. */
  var at = 0L; internal set
  /** When its stage began. */
  var since = 0L; internal set
  /** The answer that waits for his yes or no. */
  var ask: Answer? = null; internal set
  /** When its buttons came before him, or came back. */
  internal var came = -RingDesk.SETTLES
  internal var touched = -RingDesk.BUSY
  /** His hand has been on it. */
  val held get() = touched >= 0
  var answer: Answer? = null; internal set
  /** Where a declined order goes: to another captain, or back to the office. */
  var next: String? = null; internal set
  /** How long it rang: a notice never says that the phone rang when it did not. */
  var rang = 0L; internal set
  /** The server is asked how an unknown answer ended, and it did not say. */
  var checks = false; internal set
  var missed = false; internal set
  /** An end that was heard while his answer was on its way. */
  internal var heard: String? = null
  /** When the clock alone changes its stage, or null while only the server can. */
  val turns get() = when {
    stage.ended -> since + stage.lingers
    stage == Stage.SENDS -> null
    stage == Stage.UNKNOWN -> maxOf(end, since) + RingDesk.LOST
    stage == Stage.RINGS -> minOf(since + RingDesk.MINUTE, end)
    else -> end
  }
}

/**
 * The offers that wait for this captain, and what each of them does now. The owner's rule (29 December 2026): an offer rings for a full
 * minute without a break, and only his answer ends it sooner. Opening the phone, the page or the question never does.
 *
 * It holds no clock, no sound and no network: the phone's running time comes in with every call, so every case can be tried in a test.
 */
class RingDesk {
  private val list = mutableListOf<Ring>()
  /** Offers that ended, by their key: a message that comes twice, or after its own end, rings nothing. */
  private val ended = LinkedHashMap<String, String>()
  val rings: List<Ring> get() = list
  /** The one he sees and hears. */
  var front: Ring? = null; private set

  fun arrive(offer: RingOffer, now: Long): Boolean {
    if (offer.end <= now || offer.key in ended || find(offer.key) != null) return false
    if (offer.trial && list.any { !it.offer.trial && !it.stage.ended }) return false
    // The same order offered to him again: what came before is no longer an offer. And a trial gives way to a real one.
    list.filter { it.offer.order == offer.order || it.offer.trial }.forEach(::leave)
    list += Ring(offer).apply { at = now; since = now }
    choose(now)
    return true
  }

  /** Moves everything to where it stands at [now]. */
  fun tick(now: Long) {
    for (ring in list.toList()) with(ring) {
      when {
        stage.ended -> if (now >= since + stage.lingers) leave(ring)
        stage == Stage.SENDS -> Unit // only the server knows how these end
        stage == Stage.UNKNOWN -> if (now >= turns!!) leave(ring)
        now >= end -> move(ring, Stage.OVER, now)
        stage == Stage.RINGS && now >= since + MINUTE -> move(ring, if (offer.trial) Stage.OVER else Stage.WAITS, now)
      }
    }
    choose(now)
  }

  /** When [tick] will next find something to change, or null when nothing waits for the clock. */
  fun nextChange(now: Long): Long? {
    val times = list.mapNotNull { it.turns }.toMutableList()
    front?.let { first -> if (list.any { it !== first && !it.stage.ended }) stays(first)?.let(times::add) }
    return times.filter { it > now }.minOrNull() ?: times.minOrNull()
  }

  /** He asks to answer, or puts the question down. It goes on ringing under the question. */
  fun ask(key: String, answer: Answer?, now: Long) {
    val ring = find(key)?.takeIf { it.stage.answerable && it.ask != answer } ?: return
    ring.ask = answer; ring.came = now; ring.touched = now
  }

  /** The phone shows its card for the first time, or once more: it may have come under a finger that was on its way to something else. */
  fun comes(key: String, now: Long) { find(key)?.came = now }

  /** His hand is on it. */
  fun touch(key: String, now: Long) { find(key)?.touched = now }

  /** His answer. The sound ends here, with his touch, before the server has said anything. Only the first of two touches is one. */
  fun answer(key: String, answer: Answer, now: Long): Boolean {
    tick(now)
    val ring = find(key)?.takeIf { it.stage.answerable } ?: return false
    if (now - ring.came < SETTLES) return false
    ring.answer = answer; ring.touched = now
    move(ring, Stage.SENDS, now)
    return true
  }

  /** He asks how an unknown answer ended. */
  fun check(key: String, now: Long): Boolean {
    val ring = find(key)?.takeIf { it.stage == Stage.UNKNOWN } ?: return false
    ring.checks = true; ring.missed = false; ring.touched = now
    return true
  }

  /** What came back to [answer], or to the question how the offer stands when it is null. */
  fun reply(key: String, answer: Answer?, reply: Reply, now: Long) {
    val ring = find(key)?.takeIf { !it.stage.ended } ?: return
    val waits = ring.stage == Stage.SENDS && answer != null
    if (ring.checks && answer == null) { ring.checks = false; ring.missed = reply !is Reply.Stands }
    when (reply) {
      is Reply.Stands -> {
        // The phone's clock may be wrong, so the time that is left is counted from the server's.
        if (reply.now != null && reply.heard - reply.asked in 0..MAX_ROUND) {
          val shift = (reply.asked + reply.heard) / 2 - reply.now
          ring.offer = ring.offer.copy(shift = shift)
        }
        if (reply.start != null) ring.offer = ring.offer.copy(start = reply.start)
        if (!reply.number.isNullOrEmpty()) ring.offer = ring.offer.copy(number = reply.number)
        ring.next = reply.next ?: ring.next
        val stage = stages[reply.state]
        if (stage != null) move(ring, stage, now)
        else if (reply.state == "open" && (waits || ring.stage == Stage.UNKNOWN)) move(ring, Stage.FAILED, now)
      }
      Reply.Refused -> if (answer != null) move(ring, Stage.REFUSED, now) else leave(ring)
      else -> if (waits) {
        val heard = ring.heard?.let(stages::get)
        move(ring, heard ?: when (reply) { Reply.NotSent -> Stage.OFFLINE; Reply.Silent -> Stage.UNKNOWN; else -> Stage.FAILED }, now)
      }
    }
    tick(now)
  }

  /** The offer ended somewhere else: he answered on another phone or in the app, or the office took it back. Without [until], whichever offer of the order is here. */
  fun end(order: String, until: Long?, why: String, now: Long) {
    val stage = stages[why] ?: return
    if (until != null) remember("$order@$until", why)
    val ring = list.find { it.offer.order == order && (until == null || it.offer.until == until) }?.takeIf { !it.stage.ended } ?: return
    if (ring.stage == Stage.SENDS) ring.heard = why else move(ring, stage, now)
    choose(now)
  }

  /** He has read how it ended. An offer that still waits for his answer stays. */
  fun dismiss(key: String) { find(key)?.takeIf { it.stage.ended }?.let(::leave) }

  /** It never was an offer: a trial that he begins again. */
  fun drop(key: String) { find(key)?.let(::leave) }

  /** He signed out. */
  fun clear() { list.clear(); ended.clear(); front = null }

  fun find(key: String) = list.find { it.key == key }

  /** The system may end the app while an offer waits. Times count from the start of the phone, so a record is good until the phone starts again. */
  fun save(): String = JSONObject().put("front", front?.key).put("ended", JSONArray(ended.map { JSONArray(listOf(it.key, it.value)) }))
    .put("rings", JSONArray(list.map { ring -> with(ring) {
      JSONObject().put("offer", offer.save()).put("stage", stage.name).put("at", at).put("since", since).put("answer", answer?.name).put("next", next).put("rang", rang)
    } })).toString()

  fun restore(text: String) {
    clear()
    try {
      val saved = JSONObject(text)
      saved.optJSONArray("ended")?.let { all -> for (i in 0 until all.length()) all.getJSONArray(i).run { remember(getString(0), getString(1)) } }
      val all = saved.optJSONArray("rings") ?: return
      for (i in 0 until all.length()) with(all.getJSONObject(i)) {
        val offer = RingOffer.restore(getString("offer")) ?: return@with
        list += Ring(offer).also {
          // An answer that was on its way may have arrived: it is asked about, and not said again.
          it.stage = Stage.valueOf(getString("stage")).let { stage -> if (stage == Stage.SENDS) Stage.UNKNOWN else stage }
          it.since = getLong("since"); it.at = getLong("at"); it.rang = getLong("rang")
          it.answer = optString("answer").takeIf(String::isNotEmpty)?.let(Answer::valueOf)
          it.next = optString("next").takeIf(String::isNotEmpty)
        }
      }
      front = find(saved.optString("front")) ?: list.firstOrNull()
    } catch (_: JSONException) { clear() } catch (_: IllegalArgumentException) { clear() }
  }

  private fun leave(ring: Ring) {
    remember(ring.key, ring.stage.name)
    list -= ring
    if (front === ring) front = null
  }
  private fun remember(key: String, why: String) {
    ended.remove(key); ended[key] = why
    if (ended.size > REMEMBERED) ended.remove(ended.keys.first())
  }
  private fun move(ring: Ring, stage: Stage, now: Long) {
    if (ring.stage == Stage.RINGS) ring.rang += now.coerceAtMost(ring.end) - ring.since
    if (stage.answerable && !ring.stage.answerable) ring.came = now
    ring.stage = stage; ring.since = now
    ring.checks = false; ring.missed = false
    if (stage != Stage.WAITS) ring.ask = null // the question he is reading when the minute ends stays
  }

  /** Until when the one before him keeps its place while another waits. Null: until the clock or the server changes it. */
  private fun stays(ring: Ring): Long? = when (ring.stage) {
    Stage.WAITS -> ring.touched + BUSY
    // He has just read that his answer did not arrive, and is about to give it again.
    Stage.FAILED, Stage.OFFLINE, Stage.UNKNOWN -> maxOf(ring.touched, ring.since) + BUSY
    else -> if (ring.stage.ended) ring.since + RESULT else null
  }

  /** One rings at a time. The next takes its turn when the first is quiet and out of his hand, or when he has seen how it ended. */
  private fun choose(now: Long) {
    val first = front
    if (first != null && stays(first).let { it == null || now < it }) return
    val next = list.find { it.stage == Stage.NEXT }
    if (next != null) { move(next, Stage.RINGS, now); front = next }
    else if (first == null || first.stage.ended) {
      front = list.find { !it.stage.ended } ?: first ?: list.firstOrNull()
      if (front !== first) front?.came = now
    }
  }

  companion object {
    /** The owner's minute. */
    const val MINUTE = 60_000L
    /** How long he sees the end of one offer before the next one rings. */
    const val RESULT = 1_500L
    /** How long after its end an unknown result is still asked about. */
    const val LOST = 600_000L
    /** An offer, a question or a button that has just come is not answered yet: the touch was meant for what stood there. */
    const val SETTLES = 600L
    /** So long after his last touch an offer is still in his hand, and the next one does not take its place. */
    const val BUSY = 12_000L
    private const val MAX_ROUND = 15_000L
    private const val REMEMBERED = 40
    private val stages = mapOf("accepted" to Stage.TAKEN, "declined" to Stage.LEFT, "over" to Stage.OVER, "gone" to Stage.GONE,
      "withdrawn" to Stage.GONE, "held" to Stage.HELD)
  }
}
