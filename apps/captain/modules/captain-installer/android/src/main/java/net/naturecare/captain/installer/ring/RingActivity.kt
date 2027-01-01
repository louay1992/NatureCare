package net.naturecare.captain.installer.ring

import android.animation.ValueAnimator
import android.app.Activity
import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.Settings
import android.view.MotionEvent
import android.view.WindowManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import net.naturecare.captain.installer.CaptainPushService
import net.naturecare.diagnostics.NativeDiagnostics

/**
 * The page over the lock screen. The phone opens it when it rings, and his touch on the card opens it too. It draws where [Ringer.desk]
 * stands and passes his answer on: leaving it, or opening the phone, never silences the ring.
 */
class RingActivity : Activity(), Hand {
  private val ringer by lazy { Ringer.get(this) }
  private val lock by lazy { getSystemService(KeyguardManager::class.java) }
  private val locked get() = lock?.isKeyguardLocked == true
  private var page: RingPage? = null
  /** What stands on the page. It stays there to be read after the ring has forgotten it. */
  private var ring: Ring? = null
  private var seen = false
  private var met = false
  /** Since when this offer is before his eyes. */
  private var shownAt = 0L
  private var ignores = false
  /** His touch on the card has opened the page, or brought it back. */
  private var opened = false
  private val watch: () -> Unit = { draw() }

  override fun onCreate(saved: Bundle?) {
    super.onCreate(saved)
    if (leads(intent)) return
    opened = intent?.action == OPEN
    if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
    else @Suppress("DEPRECATION") window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    if (Build.VERSION.SDK_INT >= 28) window.attributes = window.attributes.apply { layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES }
    WindowCompat.setDecorFitsSystemWindows(window, false)
    if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
    val store = ringer.store
    val moves = Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled()
    page = RingPage(this, Look(store.letters, store.still || !moves, store.plain), this).also { page ->
      page.pulse = { ringer.desk.front?.takeIf { it.stage == Stage.RINGS && it.key == ring?.key }?.let { ringer.sound.beat to ringer.store.tone } }
      ViewCompat.setOnApplyWindowInsetsListener(page) { _, all ->
        all.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()).run { page.safe(left, top, right, bottom) }
        all
      }
      setContentView(page)
    }
  }
  override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); if (!leads(intent)) { opened = intent.action == OPEN; draw() } }

  /** On an open phone the card leads to the order itself, where he sees everything of it. */
  private fun leads(intent: Intent?): Boolean {
    if (intent?.action != OPEN || locked) return false
    val offer = (ringer.desk.find(intent.data?.schemeSpecificPart.orEmpty()) ?: ringer.desk.front)?.offer ?: return false
    if (offer.trial) return false
    toApp(offer.order)
    return true
  }

  override fun onStart() {
    super.onStart()
    if (isFinishing) return
    ringer.page = true; ringer.watchers += watch
    draw()
    if (!seen) { seen = true; page?.appear() }
  }
  /** Only now does he see it. */
  override fun onWindowFocusChanged(has: Boolean) { super.onWindowFocusChanged(has); if (has) ringer.stands(); if (has && !met) { met = true; shownAt = SystemClock.uptimeMillis() } }
  override fun onStop() {
    super.onStop()
    if (page == null) return
    ringer.page = false; ringer.watchers -= watch; page?.rest()
    // He folded it, or opened something over it: the card shows itself there. What is quiet or has ended does not wait behind the lock.
    when {
      isFinishing -> ringer.nudge()
      ring?.stage == Stage.RINGS || ring?.stage == Stage.SENDS -> ringer.away()
      else -> finish()
    }
  }

  private fun draw() {
    val page = page ?: return
    if (isFinishing) return
    val front = ringer.desk.front; val was = ring
    when {
      // The end of an offer stays before his eyes until he has read it. Only his own refusal needs no reading.
      front == null -> if (was == null || !was.stage.ended || was.stage == Stage.LEFT) return finish()
      // The minute is over. A page that the phone opened, and that nobody has touched, folds into the card; the others stay until the screen goes dark.
      front.stage == Stage.WAITS && was?.key == front.key && !front.held && !opened -> return finish()
    }
    val ring = front ?: was!!
    if (ring.key != was?.key) shownAt = SystemClock.uptimeMillis()
    if (opened || was == null && ring.stage == Stage.WAITS) { opened = false; ringer.touch(ring.key) }
    this.ring = ring
    // A phone that hides private words on its lock hides them on this page too, as it does on the card.
    val hide = CaptainPushService.hideAmounts(this) || locked && Settings.Secure.getInt(contentResolver, "lock_screen_allow_private_notifications", 0) == 0
    title = RingWords.page(ring, true).title
    page.show(ring, hide, locked)
    if (ring.stage == Stage.RINGS || ring.stage == Stage.SENDS) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
  }

  /** The page may come up under a finger that meant something else, so for a moment nothing on it can be touched. */
  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) { ignores = SystemClock.uptimeMillis() - shownAt < GUARD; ring?.let { ringer.touch(it.key) } }
    return ignores || super.dispatchTouchEvent(event)
  }

  // His hand --------------------------------------------------------------------------------------------------------------------

  private inline fun now(act: (Ring) -> Unit) { ring?.let { ringer.touch(it.key); act(it) } }
  override fun accept() = now { ringer.answer(it.key, Answer.ACCEPT) }
  override fun decline() = now { ringer.answer(it.key, Answer.DECLINE) }
  override fun ask(answer: Answer?) = now { ringer.ask(it.key, answer) }
  override fun check() = now { ringer.check(it.key) }
  /** The next offer may have rung behind the one he puts down: then it is before him now. */
  override fun close() = now { ringer.dismiss(it.key); if (ringer.desk.front?.stage != Stage.RINGS) finish() }
  /** The order itself is behind the lock, and it goes on ringing until he answers. Another offer may take the page while he opens the phone: he goes
   *  to the one he chose. */
  override fun open() = now { chosen ->
    if (!locked) return@now unlocked(chosen)
    if (Build.VERSION.SDK_INT >= 26) lock?.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() { override fun onDismissSucceeded() = unlocked(chosen) })
    else { @Suppress("DEPRECATION") window.addFlags(WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD); unlocked(chosen) }
  }
  private fun unlocked(chosen: Ring) { if (chosen.stage.ended) ringer.opened(chosen.key); toApp(chosen.offer.order) }
  private fun toApp(order: String) {
    try { RingNotices(this).order(order)?.let(::startActivity) } catch (problem: ActivityNotFoundException) { NativeDiagnostics.capture(problem, "ring.open") }
    finish()
  }

  companion object {
    /** Opened by the phone itself, because it rings. */
    const val RING = "ring"
    /** Opened by his touch on the card. */
    const val OPEN = "open"
    private const val GUARD = 400L
    fun intent(context: Context, action: String, key: String): Intent = Intent(context, RingActivity::class.java).setAction(action)
      .setData(Uri.fromParts("ring", key, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)
  }
}
