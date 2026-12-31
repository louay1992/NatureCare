package net.naturecare.captain.installer.ring

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.sign
import kotlin.math.sin
import kotlin.math.sqrt

/** From where it is to where it goes, and never a jump when it turns round. [response] is in seconds; a [damping] under one lets it swing past. */
internal class Spring(from: Float, private val to: Float, velocity: Float, response: Float, private val damping: Float, private val near: Float) {
  private val far = from - to
  private val speed = velocity
  private val w = (2 * PI / response).toFloat()
  private var t = 0f
  var x = from; private set
  var done = false; private set

  fun step(dt: Float) {
    if (done) return
    t += dt
    val rest: Float; val v: Float
    if (damping >= 1) {
      val c = speed + w * far; val e = exp(-w * t)
      rest = (far + c * t) * e; v = (c - w * (far + c * t)) * e
    } else {
      val d = w * sqrt(1 - damping * damping); val b = (speed + damping * w * far) / d; val e = exp(-damping * w * t)
      rest = e * (far * cos(d * t) + b * sin(d * t))
      v = e * ((b * d - damping * w * far) * cos(d * t) - (far * d + damping * w * b) * sin(d * t))
    }
    if (abs(rest) < near && abs(v) < near * 24 && t > 0.05f) { done = true; x = to } else x = to + rest
  }
}

internal fun smooth(x: Float): Float = x.coerceIn(0f, 1f).let { it * it * (3 - 2 * it) }

/**
 * Where the golden leaf is, in the page's own units, counted from the heart of the flower. It hangs on its thread and swings with every
 * strong note of the tone. The finger takes it where it is; let go near its place in the flower, or thrown towards it, it goes home, and
 * that is his yes. It holds no picture and no clock, so its whole behaviour can be tried in a test.
 */
class LeafMotion(private val landed: () -> Unit = {}) {
  enum class Mode { FLY, HANG, DRAG, IN, OUT }
  var x = 0f; private set
  var y = 0f; private set
  /** Its turn, in radians. */
  var a = 0f; private set
  var s = 1f; private set
  var alpha = 1f; private set
  var mode = Mode.IN; private set
  /** He, or his phone, wants no motion: everything is at its end at once. */
  var still = false

  /** The room, the flower's size and centre, and the leaf's. */
  var width = 0f; private set
  var room = 0f; private set
  var flower = 0f; private set
  var cy = 0f; private set
  var high = 0f; private set
  val wide get() = high * 0.482f
  /** How far under the heart it hangs, and where its place in the flower is. */
  var down = 0f; private set
  var place = 0f; private set
  private var small = 1f

  private var w = 0f
  private var jolt = -1f
  private var springs = arrayOfNulls<Spring>(4)
  private var then: (() -> Unit)? = null
  private var fell = 0f
  private val from = FloatArray(4)
  private val held = FloatArray(3)

  fun lay(width: Float, room: Float) {
    this.width = width; this.room = room
    val most = if (width > 460) 380f else 270f // a tablet has room for a larger one
    flower = ((room - 16) / 1.83f).coerceIn(92f, minOf(width * 0.66f, most).coerceAtLeast(92f))
    high = (flower * 0.86f).coerceIn(80f, most * 0.84f)
    val top = ((room - (0.95f * flower + 16 + high)) / 2).coerceAtLeast(0f)
    cy = top + flower / 2
    down = 0.45f * flower + 16 + high / 2
    place = 0.1995f * flower
    small = 0.399f * flower / high
    when (mode) { Mode.IN -> home(); Mode.HANG -> swing(); Mode.OUT -> Unit; else -> { stop(); mode = Mode.HANG; a = 0f; w = 0f; swing() } }
  }

  private fun home() { x = 0f; y = place; a = 0f; s = small }
  private fun swing() { x = -sin(a) * down; y = cos(a) * down; s = 1f }
  private fun stop() { springs.fill(null); then = null }
  /** How much of its way to the flower it has gone. */
  val near get() = ((down - y) / (down - place)).coerceIn(0f, 1f)
  val inPlace get() = mode == Mode.DRAG && near > 0.8f && abs(x) < 90
  /** The shiver of a strong note, on top of the swing. */
  val shiver get() = if (jolt >= 0 && mode == Mode.HANG) sin(jolt * 118) * 0.03f * exp(-jolt / 0.1f) else 0f

  fun hang() { stop(); mode = Mode.HANG; alpha = 1f; a = 0f; w = 0f; swing() }

  /** A strong note. It swings back and forth, and what it still has of the last one is not added up. */
  fun strike(k: Int) {
    if (still || mode != Mode.HANG) return
    val has = hypot(a, w / SWING)
    if (has < REACH) w += (if (w == 0f) (if (k % 2 == 1) 1f else -1f) else sign(w)) * (REACH - has * 0.55f) * SWING * 0.8f
    jolt = 0f
  }

  /** Moves it by [dt] seconds, and says whether there is more to come. */
  fun step(dt: Float): Boolean {
    var more = false
    if (jolt >= 0) { jolt += dt; if (jolt > 0.6f) jolt = -1f else more = true }
    if (mode == Mode.HANG) {
      repeat(3) { w += (-43 * sin(a) - 1.5f * w) * (dt / 3); a += w * (dt / 3) }
      if (abs(a) > 0.0012f || abs(w) > 0.01f) more = true else { a = 0f; w = 0f }
      swing()
    }
    if (mode == Mode.OUT && alpha > 0) {
      fell += dt / (if (still) 0.2f else 0.62f)
      val p = fell.coerceAtMost(1f); alpha = 1 - ease(p)
      if (!still) { val q = ease(p); x = from[0] + 46 * q; y = from[1] + room * 0.42f * q; a = from[2] + (1.15f - from[2]) * q; s = from[3] + (0.94f - from[3]) * q }
      if (p >= 1) alpha = 0f else more = true
    }
    if (springs.any { it != null }) {
      springs.forEachIndexed { i, spring -> spring?.run {
        step(dt)
        when (i) { 0 -> this@LeafMotion.x = x; 1 -> y = x; 2 -> a = x; else -> s = x }
      } }
      if (springs.all { it?.done != false }) { val end = then; stop(); end?.invoke() }
      more = true
    }
    return more
  }

  private fun glide(x: Float?, y: Float, a: Float?, s: Float, response: Float, damping: Float, vx: Float, vy: Float, end: () -> Unit) {
    springs[0] = x?.let { Spring(this.x, it, vx, response, damping, 0.3f) }
    springs[1] = Spring(this.y, y, vy, response, damping, 0.3f)
    springs[2] = a?.let { Spring(this.a, it, 0f, response, damping, 0.002f) }
    springs[3] = Spring(this.s, s, 0f, response, damping, 0.002f)
    then = end
  }

  /** Before it drops it is a petal of the flower. */
  fun inFlower() { stop(); mode = Mode.IN; alpha = 1f; home() }
  /** It comes out of the flower and drops to the end of its thread, so he has seen where it belongs. */
  fun drop() {
    if (still) return hang()
    inFlower(); mode = Mode.FLY
    glide(null, down, null, 1f, 0.5f, 0.72f, 0f, 0f) { mode = Mode.HANG; a = 0f; w = 0f }
  }
  fun take(vx: Float, vy: Float) {
    if (mode == Mode.IN || mode == Mode.OUT) return
    stop(); mode = Mode.FLY
    val land = { mode = Mode.IN; home(); landed() }
    if (still) land() else glide(0f, place, 0f, small, 0.32f, 1f, vx, vy, land)
  }
  fun back(vx: Float, vy: Float) {
    if (still) return hang()
    stop(); mode = Mode.FLY; alpha = 1f
    glide(0f, down, 0f, 1f, 0.46f, 0.62f, vx, vy) { mode = Mode.HANG; a = 0f; w = 0f }
  }
  /** The thread lets go of it. */
  fun fall() { if (mode == Mode.OUT) return; stop(); mode = Mode.OUT; fell = 0f; from[0] = x; from[1] = y; from[2] = a; from[3] = s }
  fun gone() { stop(); mode = Mode.OUT; alpha = 0f }

  // The hand ----------------------------------------------------------------------------------------------------------------

  fun grab() {
    if (mode == Mode.IN || mode == Mode.OUT) return
    stop(); mode = Mode.DRAG; held[0] = x; held[1] = y; held[2] = a
  }

  /** The finger has moved by this much since it took the leaf. */
  fun move(dx: Float, dy: Float) {
    if (mode != Mode.DRAG) return
    var x = held[0] + dx; var y = held[1] + dy
    val side = width * 0.3f
    if (abs(x) > side) x = sign(x) * side + band(x - sign(x) * side, 120f)
    if (y > down) y = down + band(y - down, 150f)
    if (y < place) y = place + band(y - place, 90f)
    val q = ((down - y) / (down - place)).coerceIn(0f, 1f)
    // Close to its place the flower draws it in.
    val pull = if (abs(x) < 90) smooth((q - 0.62f) / 0.34f) else 0f
    s = 1 - (1 - small) * smooth((q - 0.12f) / 0.8f)
    a = held[2] * (1 - smooth(q * 2)) + (-x / 260).coerceIn(-0.4f, 0.4f) * (1 - pull)
    this.x = x * (1 - pull * 0.86f); this.y = y + (place - y) * pull * 0.8f
  }

  /** He lets go. True when that is his yes: it was near enough, or was thrown there. */
  fun release(vx: Float, vy: Float): Boolean {
    if (mode != Mode.DRAG) return false
    val was = near
    val rest = y + vy / 1000 * GLIDE / (1 - GLIDE)
    val q = ((down - rest) / (down - place)).coerceIn(-1f, 2f)
    if (q > 0.56f && (abs(x) < 100 || was > 0.8f)) { take(vx, vy.coerceIn(-2600f, 0f)); return true }
    back(vx, vy)
    return false
  }
  fun cancel() { if (mode == Mode.DRAG) back(0f, 0f) }

  private companion object {
    const val REACH = 0.155f
    const val SWING = 6.56f
    const val GLIDE = 0.992f
    /** Past an edge it follows less and less. */
    fun band(over: Float, size: Float) = sign(over) * (1 - 1 / (abs(over) * 0.55f / size + 1)) * size
    /** cubic-bezier(.5, .05, .85, .6): it lets go slowly and falls faster. */
    fun ease(p: Float): Float {
      var lo = 0f; var hi = 1f
      repeat(14) { val t = (lo + hi) / 2; if (bezier(t, 0.5f, 0.85f) < p) lo = t else hi = t }
      return if (p >= 1) 1f else bezier((lo + hi) / 2, 0.05f, 0.6f)
    }
    fun bezier(t: Float, a: Float, b: Float) = 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t
  }
}
