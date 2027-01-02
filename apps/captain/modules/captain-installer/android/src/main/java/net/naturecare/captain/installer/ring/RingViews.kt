package net.naturecare.captain.installer.ring

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PathMeasure
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.os.SystemClock
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Button
import net.naturecare.captain.installer.R
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin

/** One moving value of the page that begins at a moment: null before and after it. */
private class Turn(private val length: Float) {
  private var began = 0L
  fun start(now: Long, delay: Long = 0) { began = now + delay }
  fun stop() { began = 0 }
  /** How far it is at [now], from 0 to 1, or null when it is not to be seen. */
  fun at(now: Long): Float? = if (began == 0L || now < began) null else ((now - began) / length).takeIf { it <= 1 }
  fun waits(now: Long) = began != 0L && now <= began + length
}

private fun out(p: Float) = 1 - (1 - p) * (1 - p) * (1 - p)

/** The flower with its empty place, the golden thread, and the golden leaf that he lifts to accept. */
@SuppressLint("ViewConstructor")
internal class LeafView(context: Context, private val still: Boolean, private val lifted: () -> Unit, private val touched: () -> Unit) : View(context) {
  /** One of the page's own units in dots. A canvas has a dot of its own, so this one has another name. */
  private val dot = resources.displayMetrics.density
  val motion = LeafMotion { shine() }.apply { still = this@LeafView.still }
  /** He may take the leaf: an answer is still to be given. */
  var open = true
    set(value) { field = value; if (!value) motion.cancel(); isClickable = value; isFocusable = value }
  /** The result is not known: the leaf is pale until it is. */
  var pale = false
    set(value) { if (field != value) { field = value; invalidate() } }
  /** Told when the size of the room has given everything its place. */
  var placed: () -> Unit = {}

  private val petal = decode(R.drawable.nc_ring_petal)
  private val gold = decode(R.drawable.nc_ring_leaf)
  private fun decode(id: Int): Bitmap = BitmapFactory.decodeResource(resources, id, BitmapFactory.Options().apply { inScaled = false })
  private val green = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
    shader = BitmapShader(petal, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { setLocalMatrix(Matrix().apply { setScale(RingFlower.WHOLE / petal.width, RingFlower.WHOLE / petal.height) }) }
  }
  private val picture = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val hollow = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xBD001609.toInt() }
  private val rim = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = 0xFFF5CF7A.toInt(); strokeWidth = 3f; strokeJoin = Paint.Join.ROUND }
  private val thread = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = 0xFFEBC36B.toInt(); strokeWidth = 1.7f; strokeCap = Paint.Cap.ROUND }
  private val wave = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = 0xFFFFDF9A.toInt(); strokeWidth = 1.6f }
  private val stands = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = -1; strokeWidth = 3f }
  private val bright = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { colorFilter = light(1.5f, 0.7f) }
  private val dull = light(1f, 0.4f)
  private fun light(by: Float, colour: Float) = ColorMatrixColorFilter(ColorMatrix().apply { setSaturation(colour); postConcat(ColorMatrix().apply { setScale(by, by, by, 1f) }) })

  /** The flower as two pictures, below and above the leaf, and the shadow of the leaf. They are drawn once for a size. */
  private var under: Bitmap? = null
  private var over: Bitmap? = null
  private var shade: Bitmap? = null
  private val line = Path()
  private val outline = Path()
  private val box = RectF()

  private var last = 0L
  private val opens = Turn(1500f)
  private val shines = Turn(1200f)
  private val sheen = Turn(if (still) 700f else 420f)
  private val waves = arrayOf(Turn(1050f), Turn(1050f))
  private val swings = Array(2) { FloatArray(3) }
  private var ring = 0
  private val heals = Turn(900f)
  /** The whole picture goes to the middle of its room when there is nothing more to lift. */
  private var centred: Spring? = null
  private var centre = 0f
  private var grows = 1f
  private var waitsUntil = 0L
  private var dropsAt = 0L
  private val now get() = SystemClock.uptimeMillis()

  init { contentDescription = "اقبل الطلب السريع"; isClickable = true; isFocusable = true; isHapticFeedbackEnabled = true }
  override fun getAccessibilityClassName(): CharSequence = Button::class.java.name
  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) { super.onInitializeAccessibilityNodeInfo(info); info.isEnabled = open }
  /** A screen reader and a keyboard ask first, as a touch without lifting does. */
  override fun performClick(): Boolean { super.performClick(); if (open) touched(); return true }

  override fun onDetachedFromWindow() { super.onDetachedFromWindow(); removeCallbacks(frame); last = 0; speed?.recycle(); speed = null }
  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    if (w == 0 || h == 0) return
    motion.lay(w / dot, h / dot)
    paint()
    placed()
  }

  // What happens to it --------------------------------------------------------------------------------------------------------

  /** The first sight of an offer: the flower opens, and its empty leaf drops out of it. */
  fun arrive() {
    if (still) return hang()
    motion.inFlower(); opens.start(now); dropsAt = now + 430; go()
  }
  fun hang() { settle(); motion.hang(); go() }
  fun strike(k: Int) {
    if (motion.mode != LeafMotion.Mode.HANG && motion.mode != LeafMotion.Mode.DRAG) return
    motion.strike(k); sheen.start(now)
    if (!still && motion.mode == LeafMotion.Mode.HANG) { ring = 1 - ring; waves[ring].start(now); swings[ring][0] = motion.x; swings[ring][1] = motion.y; swings[ring][2] = motion.a }
    go()
  }
  fun take() { settle(); motion.take(0f, 0f); go() }
  fun back() { settle(); motion.back(0f, 0f); go() }
  /** The thread lets go. The gap closes with a leaf of the flower itself: his round is what it was. */
  fun fall() { settle(); motion.fall(); heals.start(now, if (still) 0 else 240); toMiddle(1f, 260); go() }
  /** It is his: the flower with its golden leaf comes forward. */
  fun done() { dropsAt = 0; toMiddle(1.2f, 0); go() }
  /** The end stands at once, for a page that opens on it. */
  fun ended(taken: Boolean) { if (taken) motion.inFlower() else { motion.gone(); heals.start(1) }; centre = 1f; grows = if (taken) 1.2f else 1f; go() }
  private fun settle() { dropsAt = 0; centred = null; centre = 0f; grows = 1f; heals.stop(); shines.stop() }
  /** The height that is free for the flower when nothing more is to be lifted. */
  var free = 0f
    set(value) { if (field != value) { field = value; invalidate() } }
  private fun toMiddle(scale: Float, delay: Long) {
    grows = scale; waitsUntil = now + delay
    if (still) centre = 1f else centred = Spring(centre, 1f, 0f, 0.6f, if (scale > 1) 0.86f else 1f, 0.002f)
  }
  private fun shine() { if (!still) shines.start(now); performHapticFeedback(if (android.os.Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.LONG_PRESS); go() }
  private fun go() { if (last == 0L) { last = now; postOnAnimation(frame) } }

  /** One picture of the page's sixty: everything moves by the time that has passed, and it rests when nothing is left to move. */
  private val frame: Runnable = object : Runnable { override fun run() {
    val now = now
    val dt = ((now - last) / 1000f).coerceIn(0f, 0.034f)
    if (dropsAt in 1..now) { dropsAt = 0; motion.drop() }
    var more = motion.step(dt) || dropsAt != 0L
    centred?.takeIf { now >= waitsUntil }?.let { it.step(dt); centre = it.x; if (it.done) centred = null }
    more = more || centred != null || opens.waits(now) || shines.waits(now) || sheen.waits(now) || heals.waits(now) || waves.any { it.waits(now) }
    invalidate()
    last = if (more) now else 0
    if (more) postOnAnimation(this)
  } }

  // The hand -------------------------------------------------------------------------------------------------------------------

  private var speed: VelocityTracker? = null
  private var downX = 0f
  private var downY = 0f
  private var finger = 0
  private var far = 0f
  private var close = false

  @SuppressLint("ClickableViewAccessibility") // a touch without lifting calls performClick below
  override fun onTouchEvent(event: MotionEvent): Boolean {
    // The finger that took the leaf, and no other, lifts it and lets it go.
    if (event.actionMasked == MotionEvent.ACTION_DOWN) finger = event.getPointerId(0)
    val at = event.findPointerIndex(finger); if (at < 0) return speed != null
    val x = event.getX(at) / dot; val y = event.getY(at) / dot
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        if (!open || motion.mode == LeafMotion.Mode.IN || motion.mode == LeafMotion.Mode.OUT || !hits(x, y)) return false
        parent?.requestDisallowInterceptTouchEvent(true)
        dropsAt = 0; downX = x; downY = y; far = 0f; close = false
        speed = VelocityTracker.obtain().also { it.addMovement(event) }
        motion.grab(); performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK); go()
      }
      MotionEvent.ACTION_MOVE -> {
        speed?.addMovement(event) ?: return false
        far = max(far, hypot(x - downX, y - downY))
        motion.move(x - downX, y - downY)
        if (motion.inPlace != close) { close = motion.inPlace; performHapticFeedback(if (close) HapticFeedbackConstants.VIRTUAL_KEY else HapticFeedbackConstants.CLOCK_TICK) }
        go()
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP -> {
        if (event.actionIndex != at) return true
        val tracker = speed ?: return false
        tracker.addMovement(event); tracker.computeCurrentVelocity(1000)
        val vx = tracker.getXVelocity(finger) / dot; val vy = tracker.getYVelocity(finger) / dot
        tracker.recycle(); speed = null
        when {
          far < 8 -> { motion.cancel(); performClick() }
          motion.release(vx, vy) -> lifted()
        }
        go()
      }
      MotionEvent.ACTION_CANCEL -> { speed?.recycle(); speed = null; motion.cancel(); go() }
    }
    return true
  }
  private fun hits(x: Float, y: Float): Boolean {
    val dx = x - (motion.width / 2 + motion.x); val dy = y - (motion.cy + motion.y)
    val c = cos(-motion.a); val n = sin(-motion.a)
    return abs(dx * c - dy * n) <= motion.wide / 2 * motion.s + 14 && abs(dx * n + dy * c) <= motion.high / 2 * motion.s + 10
  }

  // The picture ------------------------------------------------------------------------------------------------------------------

  private fun paint() {
    val side = (motion.flower * dot).roundToInt().coerceAtLeast(1); val pad = (SHADE * dot).roundToInt()
    fun picture(petals: List<Path>, shadow: Boolean) = Bitmap.createBitmap(side + 2 * pad, side + 2 * pad, Bitmap.Config.ARGB_8888).also { map ->
      with(Canvas(map)) {
        translate(pad.toFloat(), pad.toFloat())
        val k = side / RingFlower.SIZE
        if (shadow) {
          val dark = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x80001006.toInt(); maskFilter = BlurMaskFilter(16 * dot / k, BlurMaskFilter.Blur.NORMAL) }
          val all = Path().apply { fillType = Path.FillType.WINDING; petals.forEach(::addPath) }
          save(); translate(0f, 10 * dot); scale(k, k); translate(-RingFlower.EDGE, -RingFlower.EDGE); drawPath(all, dark); restore()
        }
        scale(k, k); translate(-RingFlower.EDGE, -RingFlower.EDGE)
        petals.forEach { drawPath(it, green) }
      }
    }
    val petals = RingFlower.petals
    under?.recycle(); over?.recycle(); shade?.recycle()
    under = picture(petals.subList(16, 24) + petals.subList(8, 16).filterIndexed { i, _ -> i != RingFlower.OPEN - 8 }, true)
    over = picture(petals.subList(0, 8), false)
    val w = motion.wide; val h = motion.high
    shade = Bitmap.createBitmap(((w + 48) * dot).roundToInt(), ((h + 48) * dot).roundToInt(), Bitmap.Config.ARGB_8888).also { map ->
      with(Canvas(map)) {
        scale(dot, dot)
        val dark = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x8C000E05.toInt(); maskFilter = BlurMaskFilter(10f, BlurMaskFilter.Blur.NORMAL) }
        translate(24f, 24f); drawPath(leaf(w, h, 3f), dark)
      }
    }
    outline.set(leaf(w, h, 1f))
  }
  /** The outline of the golden leaf. */
  private fun leaf(w: Float, h: Float, m: Float) = Path().apply {
    moveTo(w / 2, m); quadTo(w - m, h * 0.24f, w - m, h / 2); quadTo(w - m, h * 0.76f, w / 2, h - m)
    quadTo(m, h * 0.76f, m, h / 2); quadTo(m, h * 0.24f, w / 2, m); close()
  }

  override fun onDraw(canvas: Canvas) {
    val now = now
    canvas.save()
    canvas.scale(dot, dot)
    val middle = motion.width / 2
    val room = if (free > 0) free else motion.room
    canvas.translate(0f, (room / 2 - motion.cy) * centre)
    (1 + (minOf(grows, (room - 12) / motion.flower) - 1) * centre).let { canvas.scale(it, it, middle, motion.cy) }
    val opening = opens.at(now)?.let { it * 1.5f }
    val shining = shines.at(now)?.let { it * 1.2f }
    if (opening != null || shining != null) each(canvas, true, opening, shining) else whole(canvas, under)
    hollow(canvas, now, opening)
    drawThread(canvas)
    waves.forEachIndexed { i, turn -> turn.at(now)?.let { p -> canvas.save()
      canvas.translate(middle + swings[i][0], motion.cy + swings[i][1]); canvas.rotate(degrees(swings[i][2])); out(p).let { canvas.scale(1 + 0.62f * it, 1 + 0.34f * it) }
      canvas.translate(-motion.wide / 2, -motion.high / 2); wave.alpha = (191 * (1 - out(p))).roundToInt(); canvas.drawPath(outline, wave); canvas.restore() } }
    drawLeaf(canvas, now, opening)
    if (opening != null || shining != null) each(canvas, false, opening, shining) else whole(canvas, over)
    canvas.restore()
  }

  private fun degrees(radians: Float) = radians * 57.29578f
  private fun whole(canvas: Canvas, map: Bitmap?) {
    map ?: return
    val left = motion.width / 2 - motion.flower / 2 - SHADE; val top = motion.cy - motion.flower / 2 - SHADE
    box.set(left, top, left + motion.flower + 2 * SHADE, top + motion.flower + 2 * SHADE)
    canvas.drawBitmap(map, null, box, picture)
  }
  private inline fun flower(canvas: Canvas, draw: Canvas.() -> Unit) {
    canvas.save()
    canvas.translate(motion.width / 2 - motion.flower / 2, motion.cy - motion.flower / 2)
    (motion.flower / RingFlower.SIZE).let { canvas.scale(it, it) }
    canvas.translate(-RingFlower.EDGE, -RingFlower.EDGE)
    canvas.draw(); canvas.restore()
  }
  private val order = (16..23) + (8..15).filter { it != RingFlower.OPEN }
  /** Leaf by leaf, from the heart outwards: when the flower opens, and when light runs through it. */
  private fun each(canvas: Canvas, below: Boolean, opening: Float?, shining: Float?) = flower(canvas) {
    for (i in if (below) order else (0..7).toList()) {
      save()
      if (opening != null) {
        val turn = if (i < 8) i else if (i < 16) i + 8 else i - 8
        val t = opening - (if (turn < 8) turn * 0.018f else 0.09f + (turn - 8) * 0.02f)
        val p = petalAt(t); scale(0.3f + 0.7f * p, 0.3f + 0.7f * p, RingFlower.CENTRE, RingFlower.CENTRE)
        rotate((if (i % 2 == 1) 14 else -14) * (1 - p), RingFlower.CENTRE, RingFlower.CENTRE)
        green.alpha = (255 * (t / 0.12f).coerceIn(0f, 1f)).roundToInt()
      }
      if (shining != null) {
        val p = ((shining - (if (below) order.indexOf(i) else 15 + i) * 0.024f) / 0.62f).coerceIn(0f, 1f)
        val up = if (p < 0.3f) p / 0.3f else 1 - (p - 0.3f) / 0.7f
        green.colorFilter = if (up > 0.01f) light(1 + 0.55f * up, 1 + 0.1f * up) else null
      }
      drawPath(RingFlower.petals[i], green)
      green.alpha = 255; green.colorFilter = null
      restore()
    }
  }
  /** One petal's own spring: response 0.5, damping 0.78. */
  private fun petalAt(t: Float): Float {
    if (t <= 0) return 0f
    val z = 0.78f; val w = (2 * Math.PI / 0.5).toFloat(); val d = w * kotlin.math.sqrt(1 - z * z)
    return 1 - kotlin.math.exp(-z * w * t) * (cos(d * t) + z * w / d * sin(d * t))
  }

  /** The empty place glows as the leaf comes near, and is there no more once it is filled or the offer is gone. */
  private fun hollow(canvas: Canvas, now: Long, opening: Float?) {
    if (motion.mode == LeafMotion.Mode.OUT) {
      val p = if (still) 1f else heals.at(now)?.let { petalAt(it * 0.9f) } ?: if (heals.waits(now)) 0f else 1f
      flower(canvas) {
        if (p < 1) { hollow.alpha = 189; rim.alpha = 128; drawPath(RingFlower.petals[RingFlower.OPEN], hollow); drawPath(RingFlower.petals[RingFlower.OPEN], rim) }
        if (p > 0) { scale(0.32f + 0.68f * p, 0.32f + 0.68f * p, RingFlower.CENTRE, RingFlower.CENTRE); drawPath(RingFlower.petals[RingFlower.OPEN], green) }
      }
      return
    }
    val seen = opening?.let { ((it - 0.18f) / 0.26f).coerceIn(0f, 1f) } ?: 1f
    hollow.alpha = (189 * seen).roundToInt()
    rim.alpha = if (motion.mode == LeafMotion.Mode.IN) 0 else (255 * seen * (0.5f + 0.5f * motion.near)).roundToInt()
    flower(canvas) { drawPath(RingFlower.petals[RingFlower.OPEN], hollow); drawPath(RingFlower.petals[RingFlower.OPEN], rim) }
  }

  private fun drawThread(canvas: Canvas) {
    if (motion.mode == LeafMotion.Mode.OUT) return
    val middle = motion.width / 2; val half = motion.high / 2 * motion.s
    val x = middle + motion.x + sin(motion.a) * half; val y = motion.cy + motion.y - cos(motion.a) * half
    val dx = x - middle; val dy = y - motion.cy
    val slack = max(0f, motion.down - motion.high / 2 - hypot(dx, dy))
    line.rewind(); line.moveTo(middle, motion.cy)
    line.quadTo(middle + dx / 2 + slack * 0.5f, motion.cy + dy / 2 + slack * 0.22f, x, y)
    if (motion.mode != LeafMotion.Mode.IN) canvas.drawPath(line, thread)
  }

  private fun drawLeaf(canvas: Canvas, now: Long, opening: Float?) {
    if (motion.alpha <= 0) return
    val seen = motion.alpha * (opening?.let { ((it - 0.18f) / 0.26f).coerceIn(0f, 1f) } ?: 1f) * (if (pale) 0.55f else 1f)
    canvas.save()
    canvas.translate(motion.width / 2 + motion.x, motion.cy + motion.y)
    canvas.rotate(degrees(motion.a + motion.shiver)); canvas.scale(motion.s, motion.s)
    picture.alpha = (255 * seen).roundToInt()
    val w = motion.wide; val h = motion.high
    if (motion.mode != LeafMotion.Mode.IN) shade?.let { box.set(-w / 2 - 24, -h / 2 - 14, w / 2 + 24, h / 2 + 34); canvas.drawBitmap(it, null, box, picture) }
    // The picture is a little larger than the leaf, so that its own edge is not cut.
    box.set(-w * 0.537f, -h * 0.518f, w * 0.537f, h * 0.518f)
    if (pale) picture.colorFilter = dull
    canvas.drawBitmap(gold, null, box, picture)
    picture.colorFilter = null; picture.alpha = 255
    sheen.at(now)?.let { bright.alpha = (255 * seen * (if (still) 0.35f else 0.6f) * (1 - out(it))).roundToInt(); canvas.drawBitmap(gold, null, box, bright) }
    if (isFocused) { canvas.translate(-w / 2, -h / 2); canvas.drawPath(outline, stands) } // the keys of a keyboard stand on it
    canvas.restore()
  }

  private companion object { const val SHADE = 34f }
}

/** The golden edge of the page is the time that is left, and it glows with every strong note. */
internal class EdgeView(context: Context, private val halo: Boolean) : View(context) {
  private val density = resources.displayMetrics.density
  private val rail = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 5 * density; color = 0x21FFFFFF }
  private val time = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 5 * density; strokeCap = Paint.Cap.ROUND }
  private val glow = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = 0xFFFFCD6E.toInt() }
  private val warm = Paint(Paint.ANTI_ALIAS_FLAG)
  private val whole = Path()
  private val part = Path()
  private val measure = PathMeasure()
  private val beat = Turn(780f)
  private var round = 0f
  /** The golden line from its outer side. */
  val line = RectF()
  /** The middle of the light behind the leaf, from the top of the page. */
  var light = 0f
    set(value) { if (field != value) { field = value; shine(); invalidate() } }
  /** What is left of the time, from 1 to 0. */
  var left = 1f
    set(value) { if (abs(field - value) * measure.length > 0.4f || value == 1f || value <= 0f) { field = value; invalidate() } }
  var colour = GOLD
    set(value) { if (field != value) { field = value; invalidate() } }

  private val inset = Rect()

  init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }
  fun strike() { beat.start(SystemClock.uptimeMillis()); postInvalidateOnAnimation() }
  /** What the phone itself keeps free. The edge stands inside it: it never runs through the clock, or through the buttons below. */
  fun safe(free: Rect) { if (inset != free) { inset.set(free); outline(); invalidate() } }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) { outline(); round = minOf(w * 0.75f, 450 * density); shine() }
  private fun outline() {
    if (width == 0) return
    // On a small phone it stands nearer to the bars and turns sharper, so that it leaves the buttons their air.
    val small = width - inset.left - inset.right <= 345 * density || height - inset.top - inset.bottom <= 700 * density
    val i = (if (small) 6.5f else 8.5f) * density; val r = (if (small) 24 else 32) * density; val half = time.strokeWidth / 2
    val x = inset.left + i; val y = inset.top + i; val right = width - inset.right - i; val bottom = height - inset.bottom - i
    line.set(x - half, y - half, right + half, bottom + half)
    whole.rewind() // it begins at the middle of the top, and runs as a clock does
    whole.moveTo((x + right) / 2, y); whole.lineTo(right - r, y); whole.arcTo(right - 2 * r, y, right, y + 2 * r, -90f, 90f, false)
    whole.lineTo(right, bottom - r); whole.arcTo(right - 2 * r, bottom - 2 * r, right, bottom, 0f, 90f, false)
    whole.lineTo(x + r, bottom); whole.arcTo(x, bottom - 2 * r, x + 2 * r, bottom, 90f, 90f, false)
    whole.lineTo(x, y + r); whole.arcTo(x, y, x + 2 * r, y + 2 * r, 180f, 90f, false); whole.close()
    measure.setPath(whole, false)
  }
  private fun shine() {
    if (round > 0) warm.shader = RadialGradient(width / 2f, light, round, intArrayOf(0x80FFD068.toInt(), 0x33FFC454, 0), floatArrayOf(0f, 0.38f, 0.72f), Shader.TileMode.CLAMP)
  }

  override fun onDraw(canvas: Canvas) {
    val now = SystemClock.uptimeMillis()
    val p = beat.at(now)
    val up = if (p == null) 0f else if (p < 0.12f) p / 0.12f else 1 - out((p - 0.12f) / 0.88f)
    if (halo) { warm.alpha = (255 * (0.6f + 0.4f * up)).roundToInt(); canvas.drawCircle(width / 2f, light, round, warm) }
    // The glow is drawn as wide soft lines: a blur would leave the graphics chip.
    if (up > 0) for ((k, wide) in floatArrayOf(26f, 18f, 11f).withIndex()) { glow.strokeWidth = wide * density; glow.alpha = (up * (26 + 18 * k)).roundToInt(); canvas.drawPath(whole, glow) }
    canvas.drawPath(whole, rail)
    if (left > 0) {
      time.color = colour
      if (left >= 1) canvas.drawPath(whole, time)
      else { part.rewind(); measure.getSegment(measure.length * (1 - left), measure.length, part, true); canvas.drawPath(part, time) }
    }
    if (beat.waits(now)) postInvalidateOnAnimation()
  }
  companion object {
    const val GOLD = 0xFFEFC66C.toInt()
    /** The colour of the time: gold, then warmer in its last minutes. */
    fun colour(left: Long) = if (left < 45_000) 0xFFFF7F6B.toInt() else if (left < 102_000) 0xFFFFA04A.toInt() else GOLD
  }
}

/** Three small leaves that say: it is on its way. */
@SuppressLint("ViewConstructor")
internal class DotsView(context: Context, private val still: Boolean) : View(context) {
  private val density = resources.displayMetrics.density
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = -1 }
  private val shape = Path().apply { val s = 7 * density; val r = s / 2; val c = s * 0.12f
    addRoundRect(0f, 0f, s, s, floatArrayOf(r, r, r, r, r, r, c, c), Path.Direction.CW) }
  init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }
  override fun onMeasure(w: Int, h: Int) = setMeasuredDimension((31 * density).roundToInt(), (7 * density).roundToInt())
  override fun onDraw(canvas: Canvas) {
    for (i in 0..2) { // from the right, as he reads
      val p = ((SystemClock.uptimeMillis() - i * 160) % 1000) / 1000f
      paint.alpha = if (still) 200 else (255 * (0.3f + 0.7f * (1 - abs(2 * p - 1)))).roundToInt()
      canvas.save(); canvas.translate((2 - i) * 12 * density, 0f); canvas.drawPath(shape, paint); canvas.restore()
    }
    if (!still) postInvalidateOnAnimation()
  }
}
