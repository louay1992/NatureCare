package net.naturecare.captain.installer.ring

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Looper
import android.os.SystemClock
import android.view.MotionEvent
import net.naturecare.captain.installer.R
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowChoreographer
import java.io.File
import java.time.Duration

/** Draws the page over the lock in every state with real graphics into build/ring-pictures, so that a change of it is looked at and not imagined. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w390dp-h844dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RingPicturesTest {
  private val out = File(System.getProperty("user.dir"), "build/ring-pictures").apply { mkdirs() }
  private val minute = RingDesk.MINUTE
  private val order = "00000000-0000-4000-8000-0000000000aa"
  @Before fun prepare() { ShadowChoreographer.setPaused(true); ShadowChoreographer.setFrameDelay(Duration.ofMillis(16)) }
  @After fun close() = ShadowChoreographer.setPaused(false)
  private fun pass(ms: Long) { var rest = ms; while (rest > 0) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(minOf(rest, 16))); rest -= 16 } }

  private inner class Scene(val name: String, val look: Look = Look(), val hide: Boolean = true, val locked: Boolean = true, area: String = "المزة", trial: Boolean = false, near: Int = 4, left: Long = 4 * minute) : Hand {
    val desk = RingDesk()
    private val wall = 1_798_550_000_000L
    val offer = RingOffer(if (trial) RingNotices.TRIAL else order, wall + left, wall + left + minute * 26, "3055", area, 15000, 30000, 2.0, near, 6, SystemClock.elapsedRealtime() - wall, trial)
    val activity: Activity = Robolectric.buildActivity(Activity::class.java).apply { get().setTheme(R.style.NcRing) }.setup().get()
    val page = RingPage(activity, look, this)
    init {
      desk.arrive(offer, SystemClock.elapsedRealtime())
      page.safe(0, (28 * activity.resources.displayMetrics.density).toInt(), 0, (20 * activity.resources.displayMetrics.density).toInt())
      activity.setContentView(page); show(); page.appear(); pass(1700)
    }
    fun show() { desk.tick(SystemClock.elapsedRealtime()); desk.front?.let { page.show(it, hide, locked) }; }
    fun shot(step: String = "", after: Long = 700): Scene { pass(after)
      val map = Bitmap.createBitmap(page.width, page.height, Bitmap.Config.ARGB_8888); page.draw(Canvas(map))
      File(out, "$name$step.png").outputStream().use { map.compress(Bitmap.CompressFormat.PNG, 100, it) }
      assertTrue("$name$step is drawn", map.getPixel(map.width / 2, 4) != 0); return this }
    fun state(says: String, answer: Answer = Answer.ACCEPT, next: String? = "captain") { desk.answer(offer.key, answer, SystemClock.elapsedRealtime()); show(); pass(400)
      desk.reply(offer.key, answer, when (says) { "none" -> Reply.NotSent; "silent" -> Reply.Silent; else -> Reply.Stands(says, next = next) }, SystemClock.elapsedRealtime()); show() }
    fun lift(part: Float) = with(page.leaf) { val d = resources.displayMetrics.density; val x = motion.width / 2 * d; val y = (motion.cy + motion.down) * d; val way = (motion.down - motion.place) * d
      fun send(action: Int, dy: Float, dx: Float = 0f) { MotionEvent.obtain(SystemClock.uptimeMillis(), SystemClock.uptimeMillis(), action, x + dx, y - dy, 0).run { onTouchEvent(this); recycle() }; pass(16) }
      send(MotionEvent.ACTION_DOWN, 0f); for (k in 1..8) send(MotionEvent.ACTION_MOVE, way * part * k / 8, 12 * d * k / 8) }
    override fun accept() { desk.answer(offer.key, Answer.ACCEPT, SystemClock.elapsedRealtime()); show() }
    override fun decline() { desk.answer(offer.key, Answer.DECLINE, SystemClock.elapsedRealtime()); show() }
    override fun ask(answer: Answer?) { desk.ask(offer.key, answer, SystemClock.elapsedRealtime()); show() }
    override fun check() = Unit
    override fun open() = Unit
    override fun close() = Unit
  }

  @Test fun `every state`() {
    Scene("a-rings").shot()
    Scene("b-amounts", hide = false).shot().apply { ask(Answer.DECLINE) }.shot("-no").apply { ask(Answer.ACCEPT) }.shot("-yes")
    Scene("c-lift").apply { lift(0.45f) }.shot("-half", 30)
    Scene("c-lift").apply { lift(0.86f) }.shot("-near", 30)
    Scene("d-sends").apply { accept() }.shot()
    Scene("e-taken").apply { state("accepted") }.shot(after = 1500)
    Scene("f-left").apply { state("declined", Answer.DECLINE) }.shot(after = 1500)
    Scene("g-over").apply { state("over") }.shot(after = 1500)
    Scene("h-offline").apply { state("none") }.shot(after = 1500)
    Scene("i-unknown").apply { state("silent") }.shot(after = 1500)
    Scene("j-trial", trial = true).shot()
    Scene("k-sun", look = Look(plain = true), hide = false).shot()
    Scene("l-late", left = 40_000).shot()
    Scene("m-struck").apply { page.leaf.strike(0) }.shot(after = 130)
    Scene("o-keys").apply { page.leaf.run { isFocusableInTouchMode = true; requestFocus() } }.shot() // a keyboard stands on the leaf
  }
  @Test fun `the first moments`() {
    val scene = Scene("n-first"); scene.page.leaf.arrive(); for (at in 1..8) scene.shot("-$at", 110)
  }
  @Test @Config(qualifiers = "w320dp-h569dp-xhdpi") fun `a small phone`() {
    Scene("s320", hide = false, area = "مساكن برزة مسبقة الصنع").shot().apply { ask(Answer.DECLINE) }.shot("-no")
    Scene("s320-large", Look(letters = 1.5f), hide = false, area = "مساكن برزة مسبقة الصنع").shot().apply { ask(Answer.ACCEPT) }.shot("-yes")
  }
  @Test @Config(qualifiers = "w360dp-h640dp-xhdpi") fun `a short phone`() { Scene("s360", hide = false).shot(); Scene("s360-large", Look(letters = 1.3f), hide = false).shot() }
  @Test @Config(qualifiers = "w430dp-h932dp-xhdpi") fun `a tall phone`() { Scene("s430", hide = false).shot() }
  @Test @Config(qualifiers = "w800dp-h1280dp-xhdpi") fun `a tablet`() { Scene("s800", hide = false).shot() }
}
