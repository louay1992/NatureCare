package net.naturecare.captain.installer.ring

import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.animation.StateListAnimator
import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.os.Build
import android.os.SystemClock
import android.text.Layout
import android.text.SpannableString
import android.text.style.LineHeightSpan
import android.text.style.RelativeSizeSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import androidx.core.view.ViewCompat
import net.naturecare.captain.installer.R
import kotlin.math.roundToInt

/** How the captain set his app: larger letters, no motion, and the plain ground that is read in the sun. */
internal data class Look(val letters: Float = 1f, val still: Boolean = false, val plain: Boolean = false)

/** What his hand can ask of the page. */
internal interface Hand {
  fun accept(); fun decline(); fun ask(answer: Answer?); fun check()
  /** The order itself, in the app. */
  fun open()
  fun close()
}

/**
 * The page itself: the words, the flower with the leaf that he lifts, the time that is left, and what he can press. It shows one [Ring]
 * and knows nothing of the phone around it, so a test can draw every state of it.
 */
@SuppressLint("ViewConstructor", "SetTextI18n")
internal class RingPage(context: Context, private val look: Look, private val hand: Hand) : FrameLayout(context) {
  private val density = resources.displayMetrics.density
  private fun dp(v: Float) = (v * density).roundToInt()
  private val regular = face(R.font.nc_ring_regular, Typeface.DEFAULT)
  private val bold = face(R.font.nc_ring_bold, Typeface.DEFAULT_BOLD)
  private val heavy = face(R.font.nc_ring_heavy, Typeface.DEFAULT_BOLD)
  private fun face(id: Int, other: Typeface) = try { ResourcesCompat.getFont(context, id) } catch (_: RuntimeException) { null } ?: other

  private val edge = EdgeView(context, halo = !look.plain)
  private val head = FrameLayout(context)
  val leaf: LeafView = LeafView(context, look.still, ::lifted) { hand.ask(Answer.ACCEPT) }.apply { id = R.id.nc_ring_leaf; plainFocus(this) }
  private fun lifted() { hand.accept(); if (ring?.stage?.answerable == true) leaf.back() }
  private val time = label(bold, 24f, 1.35f).apply { typeface = heavy; fontFeatureSettings = "tnum" }
  private val part = label(regular, 14f, 1.4f)
  private val start = label(bold, 24f, 1.35f).apply { typeface = heavy; fontFeatureSettings = "tnum" }
  private val left = fact("بقي لتقبل", time, label(regular, 14f, 1.4f).apply { say(this, "دقيقة") }, Gravity.RIGHT)
  private val leaves = fact("انطلق قبل", start, part, Gravity.LEFT)
  private val stage = FrameLayout(context)
  private val foot = FrameLayout(context)
  private val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
  private val veil = View(context).apply { setBackgroundColor(-0x1000000) }

  private var ring: Ring? = null
  private var stood: Stage? = null
  private var hide = true
  private var locked = true
  private val inset = Rect()
  /** The size of the letters that lets everything stand whole on this phone. */
  private var size = 1f
  /** So little room that the leaf has none: a button stands in its place. */
  private var bare = false
  /** A long name of an area on a small phone: the headline is smaller, so that the leaf keeps its room. */
  private var tight = false
  /** The time that is left, in the headline when the leaf and what stands beside it have no room. */
  private var timeLine: TextView? = null
  private var fitted: Any? = null
  private var strikes = 0
  /** When the first strong note of the ring falls, and the tone. Null while it does not ring. */
  var pulse: () -> Pair<Long, Tone>? = { null }

  init {
    background = Ground(if (look.plain) null else BitmapFactory.decodeResource(resources, R.drawable.nc_ring_ground))
    isMotionEventSplittingEnabled = false
    clipChildren = false; column.clipChildren = false; head.clipChildren = false; stage.clipChildren = false; foot.clipChildren = false
    stage.addView(leaf, LayoutParams(MATCH, MATCH))
    stage.addView(leaves, LayoutParams(0, WRAP, Gravity.LEFT or Gravity.TOP))
    stage.addView(left, LayoutParams(0, WRAP, Gravity.RIGHT or Gravity.TOP))
    column.addView(head, LinearLayout.LayoutParams(MATCH, WRAP))
    column.addView(stage, LinearLayout.LayoutParams(MATCH, 0, 1f))
    addView(edge, LayoutParams(MATCH, MATCH))
    addView(column, LayoutParams(MATCH, MATCH, Gravity.CENTER_HORIZONTAL))
    addView(foot, LayoutParams(MATCH, WRAP, Gravity.CENTER_HORIZONTAL or Gravity.BOTTOM))
    if (!look.still) addView(veil, LayoutParams(MATCH, MATCH))
    ViewCompat.setAccessibilityLiveRegion(head, ViewCompat.ACCESSIBILITY_LIVE_REGION_POLITE)
    ViewCompat.setAccessibilityLiveRegion(foot, ViewCompat.ACCESSIBILITY_LIVE_REGION_POLITE)
    leaf.placed = ::place
  }

  /** The screen has come on: the page appears out of the dark. */
  fun appear() { if (veil.parent != null) veil.animate().alpha(0f).setDuration(460).setInterpolator(PathInterpolator(0.4f, 0f, 0.3f, 1f)).withEndAction { removeView(veil) } }
  /** What the phone itself keeps free at its edges. */
  fun safe(left: Int, top: Int, right: Int, bottom: Int) { if (inset.left != left || inset.top != top || inset.right != right || inset.bottom != bottom) { inset.set(left, top, right, bottom); edge.safe(inset); requestLayout() } }

  // What it shows ---------------------------------------------------------------------------------------------------------------

  fun show(ring: Ring, hide: Boolean, locked: Boolean) {
    val fresh = this.ring?.key != ring.key
    this.ring = ring; this.hide = hide; this.locked = locked
    if (fresh) { stood = null; fitted = null; strikes = 0; head.tag = null; foot.tag = null; edge.alpha = 1f }
    if (width > 0 && !fresh) words() else requestLayout()
    move(ring, fresh)
    removeCallbacks(clock); clock.run()
    removeCallbacks(beat); beat.run()
  }

  private fun words() {
    val ring = ring ?: return
    turn(head, if (ring.stage in open) "open" else ring.stage.name, RingWords.page(ring, hide)) { headline(RingWords.page(ring, hide)) }
    val kind = kind(ring)
    turn(foot, kind, listOf(kind, locked, bare, ring.answer, ring.checks)) { below(kind, ring) }
    val sees = ring.stage.answerable
    for (fact in listOf(left, leaves)) if (fact.tag != sees) {
      val fades = fact.tag != null && !look.still
      fact.tag = sees; fact.animate().cancel()
      if (sees) fact.visibility = VISIBLE
      if (!fades) { fact.alpha = if (sees) 1f else 0f; if (!sees) fact.visibility = INVISIBLE }
      else fact.animate().alpha(if (sees) 1f else 0f).setDuration(200).withEndAction { if (fact.tag == false) fact.visibility = INVISIBLE }
    }
    say(start, RingWords.clock(ring.offer.start)); say(part, RingWords.part(ring.offer.start))
    leaves.contentDescription = "انطلق قبل ${start.text} ${part.text}"
  }

  /** The leaf, the flower and the edge follow where the offer stands. */
  private fun move(ring: Ring, fresh: Boolean) {
    val now = ring.stage; val was = stood
    leaf.open = now.answerable
    leaf.importantForAccessibility = if (now.answerable) IMPORTANT_FOR_ACCESSIBILITY_YES else IMPORTANT_FOR_ACCESSIBILITY_NO
    leaf.pale = now == Stage.UNKNOWN
    if (now == was) return
    stood = now
    val lost = now.ended && now != Stage.TAKEN
    if (fresh) when {
      now == Stage.TAKEN || lost -> { leaf.ended(!lost); if (lost) edge.alpha = 0f }
      now == Stage.SENDS && ring.answer == Answer.ACCEPT -> leaf.ended(true)
      now == Stage.RINGS && SystemClock.elapsedRealtime() - ring.at < 1500 -> leaf.arrive()
      else -> leaf.hang()
    } else {
      val inFlower = leaf.motion.mode == LeafMotion.Mode.IN || leaf.motion.mode == LeafMotion.Mode.FLY
      when {
        now == Stage.SENDS -> if (ring.answer == Answer.ACCEPT && !inFlower) leaf.take()
        now == Stage.TAKEN -> { if (!inFlower) leaf.take(); leaf.done() }
        lost -> { leaf.fall(); edge.animate().alpha(0f).setDuration(if (look.still) 0 else 400) }
        now != Stage.RINGS && now != Stage.WAITS -> if (inFlower) leaf.back()
      }
      if (now == Stage.TAKEN) toMiddle()
    }
  }
  private fun toMiddle() {
    val to = stage.top + column.top + leaf.free / 2 * density
    if (look.still) edge.light = to
    else ValueAnimator.ofFloat(edge.light, to).apply { duration = 420; interpolator = OUT; addUpdateListener { edge.light = it.animatedValue as Float } }.start()
  }

  private val clock: Runnable = object : Runnable { override fun run() {
    val ring = ring ?: return
    val now = SystemClock.elapsedRealtime(); val rest = (ring.end - now).coerceAtLeast(0)
    if (ring.stage == Stage.TAKEN) { edge.left = 1f; edge.colour = EdgeView.GOLD; return }
    if (ring.stage.ended) return
    val said = RingWords.left(rest)
    if (time.text.toString() != said) { say(time, said); timeLine?.let { say(it, "بقي لتقبل $said دقيقة") }; left.contentDescription = "بقي لتقبل ${RingWords.spoken(rest)}" }
    edge.left = rest.toFloat() / (ring.end - ring.at).coerceAtLeast(1)
    edge.colour = EdgeView.colour(rest)
    if (isAttachedToWindow || parent != null) postDelayed(this, if (look.still) rest % 1000 + 1 else minOf(rest % 1000 + 1, 100))
  } }

  /** The page moves with every strong note, whether the phone is heard or only shakes. */
  private val beat: Runnable = object : Runnable { override fun run() {
    val (first, tone) = pulse() ?: return
    val now = SystemClock.elapsedRealtime()
    if (first == 0L) { postDelayed(this, 120); return }
    if (struck in 1..now) { leaf.strike(strikes++); edge.strike() }
    val gone = now - first
    val next = if (gone < 0) first else { val turn = gone / tone.length; (tone.beats.map { first + turn * tone.length + it } + (first + (turn + 1) * tone.length)).first { it > now } }
    struck = next
    postDelayed(this, next - now)
  } }
  private var struck = 0L

  /** The offer rests or has ended: nothing moves and nothing is asked again. */
  fun rest() { removeCallbacks(clock); removeCallbacks(beat); struck = 0 }

  // Its measure ------------------------------------------------------------------------------------------------------------------

  override fun onMeasure(w: Int, h: Int) {
    val wide = MeasureSpec.getSize(w); val high = MeasureSpec.getSize(h)
    val ring = ring
    if (ring != null && wide > 0 && high > 0) {
      val want = listOf(wide, high, Rect(inset), ring.key, hide, locked, resources.configuration.fontScale)
      if (want != fitted) { fitted = want; fit(ring, wide, high) }
    }
    super.onMeasure(w, h)
  }

  /** Gives everything its place. What stands above and below the flower keeps its height, so the flower never moves while the words change. */
  private fun fit(ring: Ring, wide: Int, high: Int) {
    val w = (wide - inset.left - inset.right) / density; val h = (high - inset.top - inset.bottom) / density
    val narrow = w <= 345; val short = h <= 700
    val side = if (narrow) 18f else 22f; val above = if (short) 20f else if (narrow) 24f else 30f; val under = if (short) 16f else 22f
    page = Fit(w, minOf(w, 600f) - 2 * side, short, narrow)
    val room = h - above - under
    val real = resources.configuration.fontScale * look.letters
    size = real.coerceIn(0.85f, 1.6f) * (if (w >= 600) 1.25f else 1f); bare = false; tight = false
    var top: Int; var bottom: Int
    while (true) {
      top = maxOf(heightOf(headline(RingWords.page(ring, hide)), page.column), heightOf(headline(LONG), page.column)) + dp(if (short) 0f else 8f)
      bottom = listOf("ask", "no", "yes").maxOf { heightOf(below(it, ring), minOf(page.column, 440f)) }
      val rest = room - (top + bottom) / density
      if (rest >= if (bare) 10f else LEAST) break
      if (!tight && !bare && size <= maxOf(1f, real * 0.9f)) { tight = true; continue }
      // Who asks for large letters gets them: before they shrink to ordinary ones, the picture gives them its room.
      if (size > if (real > 1.2f) real * 0.8f else 0.86f) { size -= 0.05f; continue }
      if (bare) break
      bare = true; size = real.coerceIn(0.85f, 1.6f)
    }
    stage.visibility = if (bare) INVISIBLE else VISIBLE
    head.minimumHeight = top
    foot.minimumHeight = bottom
    (foot.layoutParams as LayoutParams).run { width = dp(minOf(page.column, 440f)); bottomMargin = inset.bottom + dp(under) }
    (column.layoutParams as LayoutParams).width = dp(page.column)
    column.setPadding(0, inset.top + dp(above), 0, inset.bottom + dp(under) + bottom)
    column.translationX = (inset.left - inset.right) / 2f; foot.translationX = column.translationX
    for ((fact, digits) in listOf(left to time, leaves to start)) {
      fact.layoutParams.width = dp(minOf(page.column / 2 - (if (narrow) 42 else 58) + 0f, 150f))
      for (i in 0 until fact.childCount) (fact.getChildAt(i) as TextView).let { sized(it, if (narrow && it === digits) 20f else null); it.layoutParams = row(it) }
    }
    head.tag = null; foot.tag = null; timeLine = null
    words()
  }
  private data class Fit(val width: Float, val column: Float, val short: Boolean, val narrow: Boolean)
  private var page = Fit(390f, 346f, short = false, narrow = false)
  private fun heightOf(view: View, w: Float): Int { view.measure(MeasureSpec.makeMeasureSpec(dp(w), MeasureSpec.EXACTLY), 0); return view.measuredHeight }

  /** The facts stand beside the leaf, and the light behind it. */
  private fun place() {
    val at = leaf.motion.cy + leaf.motion.down
    for (fact in listOf(left, leaves)) {
      fact.measure(MeasureSpec.makeMeasureSpec(fact.layoutParams.width, MeasureSpec.EXACTLY), 0)
      fact.translationY = at * density - fact.measuredHeight / 2f
    }
    post { edge.light = column.top + stage.top + if (ring?.stage?.ended == true) leaf.free / 2 * density else (leaf.motion.cy + leaf.motion.down * 0.9f) * density }
  }

  // Its words ----------------------------------------------------------------------------------------------------------------------

  private fun label(face: Typeface, sp: Float, line: Float) = TextView(context).apply {
    typeface = face; setTextColor(WHITE); includeFontPadding = false; tag = floatArrayOf(sp, line)
    if (Build.VERSION.SDK_INT >= 23) breakStrategy = Layout.BREAK_STRATEGY_BALANCED
    sized(this)
  }
  /** The tails of Arabic letters reach far below their line. The view is that much taller than its line, and what follows stands as if it were not. */
  private fun tail(view: TextView) = (view.textSize * 0.32f).roundToInt()
  private fun sized(view: TextView, sp: Float? = null, most: Float = Float.MAX_VALUE) = view.apply {
    val (own, line) = tag as FloatArray
    val px = minOf((sp ?: own) * size, most) * density
    setTextSize(TypedValue.COMPLEX_UNIT_PX, px)
    if (this !is Button) { setPadding(0, 0, 0, tail(this)); say(this, text) }
  }
  private fun say(view: TextView, words: CharSequence) {
    val (_, line) = view.tag as FloatArray
    view.text = SpannableString(words).apply { getSpans(0, length, Rows::class.java).forEach(::removeSpan); setSpan(Rows((view.textSize * line).roundToInt()), 0, length, 0) }
  }
  private fun row(view: View, above: Float = 0f) = LinearLayout.LayoutParams(MATCH, view.layoutParams?.height ?: WRAP).apply {
    topMargin = dp(above); if (view is TextView && view !is Button) bottomMargin = -tail(view)
  }
  private fun fact(name: String, value: TextView, under: TextView, side: Int) = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    for (view in listOf(label(regular, 14f, 1.5f).apply { say(this, name) }, value, under)) addView(view.apply { gravity = side; setTextColor(SOFT); if (view === value) setTextColor(WHITE) }, row(view))
    if (Build.VERSION.SDK_INT >= 28) isScreenReaderFocusable = true
  }
  private fun stack(vararg rows: View?, gap: Float = 0f) = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL; clipChildren = false
    rows.filterNotNull().forEachIndexed { i, view -> addView(view, row(view, (if (i > 0) gap else 0f) + (view.getTag(ABOVE) as? Float ?: 0f))) }
  }
  private fun line(face: Typeface, words: CharSequence, sp: Float, line: Float, colour: Int = WHITE, above: Float = 0f, most: Float = Float.MAX_VALUE) =
    label(face, sp, line).apply { text = words; setTextColor(colour); gravity = Gravity.CENTER_HORIZONTAL; setTag(ABOVE, above); sized(this, most = most) }

  private fun headline(words: Page): View = stack(
    line(heavy, words.title, if (tight || bare) 23f else 30f, 1.4f, most = page.width * 0.088f).also { ViewCompat.setAccessibilityHeading(it, true) },
    words.text.takeIf(String::isNotEmpty)?.let { line(regular, it, 16f, 1.6f, SOFT, if (page.short) 4f else 8f) },
    words.money?.let { money ->
      val above = if (page.short) 6f else 14f
      if (words.note == null) line(heavy, money, 27f.coerceAtMost(27f * 1.2f / size), 1.45f, GOLD, above, page.width * 0.08f)
      else line(heavy, SpannableString("\u200F$money ل.س").apply { setSpan(RelativeSizeSpan(0.42f), money.length + 1, length, 0) }, (if (page.short) 38f else 46f).let { it.coerceAtMost(it * 1.2f / size) }, 1.25f, GOLD, above, page.width * 0.13f)
    },
    words.note?.let { line(regular, if (size > 1.1f) it.removeSuffix(RingWords.USUAL) else it, 15f, 1.5f, SOFT) },
    if (bare && ring?.stage?.ended == false) line(bold, "بقي لتقبل ${RingWords.left(ring!!.end - SystemClock.elapsedRealtime())} دقيقة", 16f, 1.6f, above = 6f).also { timeLine = it } else null)

  private fun kind(ring: Ring) = when {
    ring.stage == Stage.SENDS -> "send"
    ring.stage == Stage.UNKNOWN -> if (ring.checks) "send" else "lost"
    ring.stage == Stage.REFUSED -> "app"
    ring.stage.ended -> if (ring.stage == Stage.TAKEN && !ring.offer.trial) "took" else "end"
    ring.ask == Answer.DECLINE -> "no"
    ring.ask == Answer.ACCEPT -> "yes"
    else -> "ask"
  }
  private fun caption(words: String, small: String?) = stack(line(bold, words, 17f, 1.55f), small?.let { line(regular, it, 14f, 1.6f, SOFT) })
  /** What stands under the flower: the way to answer, the question before it, or what is left to do. */
  private fun below(kind: String, ring: Ring): View {
    val gap = if (page.short) 8f else 10f
    val ask = RingWords.question(ring)
    return when (kind) {
      "send" -> FrameLayout(context).apply {
        val all = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL; clipChildren = false; isBaselineAligned = false }
        all.addView(DotsView(context, look.still), LinearLayout.LayoutParams(WRAP, WRAP).apply { rightMargin = dp(8f) })
        line(bold, RingWords.sending(ring), 17f, 1.55f).let { all.addView(it, row(it).apply { width = WRAP }) }
        clipChildren = false
        addView(all, LayoutParams(WRAP, WRAP, Gravity.CENTER_HORIZONTAL or Gravity.TOP))
      }
      "lost" -> button(R.id.nc_ring_check, "تحقّق من النتيجة", true) { hand.check() }
      "took" -> stack(line(regular, "اسم الزبون وعنوانه يظهران بعد فتح الهاتف", 14f, 1.6f, SOFT).takeIf { locked },
        button(R.id.nc_ring_open, if (locked) "افتح الهاتف وابدأ" else "افتح الطلب", true) { hand.open() }, button(R.id.nc_ring_later, "لاحقاً", false) { hand.close() }, gap = gap)
      "app" -> stack(button(R.id.nc_ring_open, "افتح التطبيق", true) { hand.open() }, button(R.id.nc_ring_later, "حسناً", false) { hand.close() }, gap = gap)
      "end" -> button(R.id.nc_ring_later, if (ring.offer.trial) "تم" else "حسناً", false) { hand.close() }
      "no" -> (ask ?: Card("تعتذر عن هذا الطلب؟", "ينتقل فوراً إلى غيرك، ولا يمكنك التراجع.")).let {
        stack(caption(it.title, it.text), pair(button(R.id.nc_ring_yes, "نعم، أعتذر", false) { hand.decline() }, button(R.id.nc_ring_back, "رجوع", true) { hand.ask(null) }), gap = gap) }
      "yes" -> (ask ?: Card("تقبل هذا الطلب؟", "تنطلق به قبل ${RingWords.clock(ring.offer.start)} ${RingWords.part(ring.offer.start)}.")).let {
        stack(caption(it.title, it.text), pair(button(R.id.nc_ring_yes, "نعم، أقبله", true) { hand.accept() }, button(R.id.nc_ring_back, "رجوع", false) { hand.ask(null) }), gap = gap) }
      else -> stack(if (bare) button(R.id.nc_ring_accept, "أقبل الطلب", true) { hand.ask(Answer.ACCEPT) } else caption("ارفع الورقة إلى الزهرة لتقبل", "أو المسها"),
        pair(button(R.id.nc_ring_read, "راجعه أولاً", false) { hand.open() }.takeIf { !ring.offer.trial }, button(R.id.nc_ring_decline, "أعتذر عنه", false) { hand.ask(Answer.DECLINE) }), gap = gap)
    }
  }

  /** What a keyboard stands on shows it by its own edge, and Android draws no light rectangle over it. */
  private fun plainFocus(view: View) { if (Build.VERSION.SDK_INT >= 26) view.defaultFocusHighlightEnabled = false }

  private fun button(name: Int, words: String, ivory: Boolean, press: () -> Unit) = Button(context).apply {
    id = name; plainFocus(this); text = words; isAllCaps = false; typeface = bold; includeFontPadding = false; tag = floatArrayOf(if (ivory) 17f else 16f, 1.4f); sized(this)
    setTextColor(if (ivory) INK else WHITE); gravity = Gravity.CENTER
    val high = dp(if (ivory) 58f else 54f); minHeight = high; minimumHeight = high; minWidth = 0; minimumWidth = 0
    setPadding(dp(10f), dp(8f), dp(10f), dp(8f))
    background = Dew(density, ivory, look.plain)
    elevation = if (ivory) 6 * density else 0f
    stateListAnimator = if (look.still) null else StateListAnimator().apply {
      addState(intArrayOf(android.R.attr.state_pressed), scaled(0.97f, 120)); addState(intArrayOf(), scaled(1f, 180))
    }
    setOnClickListener { press() }
  }
  private fun scaled(to: Float, ms: Long) = AnimatorSet().apply { duration = ms; interpolator = OUT; playTogether(ObjectAnimator.ofFloat(null, View.SCALE_X, to), ObjectAnimator.ofFloat(null, View.SCALE_Y, to)) }

  /** Two buttons side by side, the first of them on the right, or one above the other when a word would not stand whole. */
  private fun pair(first: Button?, second: Button): View {
    first ?: return second
    val half = (minOf(page.column, 440f) - 10) / 2 - 20
    val tall = listOf(first, second).any { it.paint.measureText(it.text.toString()) / density > half }
    if (tall) return stack(first, second, gap = 8f)
    val high = maxOf(first.minHeight, second.minHeight)
    return LinearLayout(context).apply {
      clipChildren = false; isBaselineAligned = false
      addView(second, LinearLayout.LayoutParams(0, WRAP, 1f).apply { rightMargin = dp(10f) }); addView(first, LinearLayout.LayoutParams(0, WRAP, 1f))
      for (b in listOf(first, second)) { b.minHeight = high; b.minimumHeight = high }
      second.accessibilityTraversalAfter = first.id
    }
  }

  /** The old words leave and the new ones rise in their place. The same words with another number are only said again. */
  private fun turn(box: FrameLayout, kind: String, says: Any, make: () -> View) {
    val was = box.tag as? Pair<*, *>
    if (was?.first == kind && was.second == says) return
    box.tag = kind to says
    val old = (0 until box.childCount).map(box::getChildAt)
    val new = make()
    val at = LayoutParams(MATCH, WRAP, if (box === foot && kind != "send") Gravity.BOTTOM else Gravity.TOP)
    // What is left to do after an answer may need more room than the way to it: the flower then stands in the middle of what remains.
    if (box === foot) leaf.free = (stage.height - (heightOf(new, box.layoutParams.width / density) - box.minimumHeight).coerceAtLeast(0)) / density
    if (box === foot && was != null && was.first != kind) turned = SystemClock.uptimeMillis()
    if (was == null || was.first == kind) { box.removeAllViews(); box.addView(new, at); return }
    for (view in old) if (view.tag != GOES) {
      view.tag = GOES; view.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS; still(view)
      if (look.still) box.removeView(view) else view.animate().alpha(0f).setDuration(120).withEndAction { box.removeView(view) }
    }
    box.addView(new, at)
    new.alpha = 0f
    if (look.still) new.animate().alpha(1f).setDuration(160)
    else { new.translationY = 12 * density; new.animate().alpha(1f).translationY(0f).setStartDelay(116).setDuration(280).setInterpolator(OUT) }
  }
  /** When other buttons took the place of the ones he saw. A touch that comes with them was meant for the old ones. */
  private var turned = -SETTLES
  private var ignores = false
  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) ignores = SystemClock.uptimeMillis() - turned < SETTLES && event.y >= foot.y && event.y <= foot.y + foot.height
    return ignores || super.dispatchTouchEvent(event)
  }
  /** What leaves can no longer be pressed. */
  private fun still(view: View) { view.isClickable = false; view.isEnabled = view !is Button; (view as? ViewGroup)?.let { for (i in 0 until it.childCount) still(it.getChildAt(i)) } }

  private companion object {
    const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
    const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT
    const val WHITE = -1
    const val SOFT = 0xF2FFFFFF.toInt()
    const val GOLD = 0xFFFFE3A1.toInt()
    const val INK = 0xFF0A3F1F.toInt()
    const val GOES = "goes"
    const val SETTLES = 400L
    val ABOVE = R.id.nc_ring_above
    /** The least room in which the flower and the leaf are still seen well. */
    const val LEAST = 186f
    /** The longest of the short pages, so that the flower stays where it is when one of them comes. */
    val LONG = Page("النتيجة غير مؤكدة", "انقطع الردّ بعد الإرسال. قد يكون جوابك وصل، فلا تكرره.")
    val open = setOf(Stage.NEXT, Stage.RINGS, Stage.WAITS, Stage.SENDS)
    val OUT = PathInterpolator(0.16f, 1f, 0.3f, 1f)
  }
}

/** Every line has this height, with its letters in the middle of it. */
private class Rows(private val high: Int) : LineHeightSpan {
  override fun chooseHeight(text: CharSequence, start: Int, end: Int, top: Int, line: Int, m: Paint.FontMetricsInt) {
    m.ascent -= (high - (m.descent - m.ascent)) / 2; m.descent = m.ascent + high
    m.top = m.ascent; m.bottom = m.descent
  }
}

/** The leaf of the brand, near enough to see its veins, and darker towards the hand. */
private class Ground(private val picture: Bitmap?) : Drawable() {
  private val leaf = Paint(Paint.FILTER_BITMAP_FLAG)
  private val dark = Paint()
  private val place = Matrix()
  override fun onBoundsChange(b: Rect) {
    val p = picture ?: return
    val by = maxOf(b.width() / p.width.toFloat(), b.height() / p.height.toFloat()); place.setScale(by, by)
    dark.shader = LinearGradient(0f, 0f, 0f, b.height().toFloat(), intArrayOf(0x1F021E0E, 0x61021A0C, 0xBD02160A.toInt()), floatArrayOf(0f, 0.46f, 1f), Shader.TileMode.CLAMP)
  }
  override fun draw(canvas: Canvas) {
    canvas.drawColor(if (picture == null) 0xFF073F1E.toInt() else 0xFF0A4A24.toInt())
    picture?.let { canvas.drawBitmap(it, place, leaf); canvas.drawRect(bounds, dark) }
  }
  override fun setAlpha(alpha: Int) = Unit
  override fun setColorFilter(filter: ColorFilter?) = Unit
  @Deprecated("Deprecated in Java") override fun getOpacity() = PixelFormat.OPAQUE
}

/** A drop of dew on the leaf, or ivory for what the page asks of him first. */
private class Dew(private val density: Float, private val ivory: Boolean, private val plain: Boolean) : Drawable() {
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
  private val rim = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private val shape = Path()
  private var pressed = false
  private var focused = false
  private fun rounded(b: Rect, i: Float) = Path().apply { val r = minOf(27 * density, b.height() / 2f) - i; val s = 10 * density - i
    addRoundRect(b.left + i, b.top + i, b.right - i, b.bottom - i, floatArrayOf(r, r, r, r, r, r, s, s), Path.Direction.CW) }
  override fun onBoundsChange(b: Rect) {
    shape.set(rounded(b, 0f))
    if (ivory) fill.color = 0xFFFFFEF7.toInt() else if (plain) fill.color = 0x24FFFFFF
    else { fill.color = -1; fill.shader = LinearGradient(0f, b.top.toFloat(), 0f, b.bottom.toFloat(), intArrayOf(0x75002610, 0x57002610, 0x29C8FF96), floatArrayOf(0f, 0.62f, 1f), Shader.TileMode.CLAMP) }
  }
  override fun draw(canvas: Canvas) {
    canvas.drawPath(shape, fill)
    if (pressed) canvas.drawPath(shape, over.apply { color = if (ivory) 0x1A0A3F1F else 0x29FFFFFF })
    if (!ivory || focused) {
      val wide = (if (focused) 3f else if (plain) 1.5f else 1f) * density
      rim.strokeWidth = wide; rim.color = if (focused) (if (ivory) 0xFF0A3F1F.toInt() else -1) else if (plain) 0xB3FFFFFF.toInt() else 0x52FFFFFF
      canvas.drawPath(rounded(bounds, wide / 2), rim)
    }
  }
  private val over = Paint(Paint.ANTI_ALIAS_FLAG)
  override fun isStateful() = true
  override fun onStateChange(state: IntArray): Boolean {
    val p = android.R.attr.state_pressed in state; val f = android.R.attr.state_focused in state
    if (p == pressed && f == focused) return false
    pressed = p; focused = f; invalidateSelf(); return true
  }
  override fun getOutline(outline: Outline) = outline.setRoundRect(bounds, minOf(27 * density, bounds.height() / 2f))
  override fun setAlpha(alpha: Int) = Unit
  override fun setColorFilter(filter: ColorFilter?) = Unit
  @Deprecated("Deprecated in Java") override fun getOpacity() = PixelFormat.TRANSLUCENT
}
