package net.naturecare.captain.installer.ring

import android.Manifest
import android.app.Application
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView
import net.naturecare.captain.installer.CaptainPushService
import net.naturecare.captain.installer.R
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowChoreographer
import java.time.Duration
import java.util.concurrent.Executor

/** The page over the lock screen, from the light of the screen to his answer. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w390dp-h844dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RingPageTest {
  private val app: Application = RuntimeEnvironment.getApplication()
  private val minute = RingDesk.MINUTE
  private val order = "00000000-0000-4000-8000-0000000000aa"
  private val other = "00000000-0000-4000-8000-0000000000bb"
  private val lock = shadowOf(app.getSystemService(KeyguardManager::class.java))
  private var state = "open"
  private var reply: (JSONObject) -> Pair<Int, String>? = { r ->
    200 to """{"ok":true,"state":"${mapOf("offer_accept" to "accepted", "offer_decline" to "declined")[r.getString("action")] ?: state}"}""" }
  private val stub = StubServer { reply(it) }
  private lateinit var ringer: Ringer
  private lateinit var page: ActivityController<RingActivity>

  private fun wall() = System.currentTimeMillis()
  @Before fun prepare() {
    // The page moves only as time passes here, and does not carry the clock along with it.
    ShadowChoreographer.setPaused(true); ShadowChoreographer.setFrameDelay(Duration.ofMillis(16))
    shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
    ComponentName(app, "net.naturecare.captain.MainActivity").let { main ->
      shadowOf(app.packageManager).addActivityIfNotPresent(main)
      shadowOf(app.packageManager).addIntentFilterForActivity(main, IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) })
    }
    app.getSharedPreferences("native-push-v1", Context.MODE_PRIVATE).edit().clear().putString("installation_id", "phone").putString("secret", "a".repeat(64))
      .putString("account_id", "owner").putString("binding_id", "binding").putString("token", "token").commit()
    ringer = Ringer(app, RingServer(stub.url, "key", 300, 300), Executor { it.run() }).also { Ringer.shared = it }
    lock.setKeyguardLocked(true)
  }
  @After fun close() { ringer.clear(); stub.close(); ShadowChoreographer.setPaused(false) }

  private fun arrives(id: String = order, left: Long = 5 * minute, area: String = "المزة") {
    ringer.hear(mapOf("kind" to "express_ring", "order_id" to id, "now" to "${wall()}", "until" to "${wall() + left}", "start" to "${wall() + left + minute}",
      "number" to "3055", "area" to area, "base" to "15000", "fee" to "30000", "factor" to "2", "near" to "4", "active" to "6", "binding_id" to "binding", "app_scope" to "captain"))
    shadowOf(app).nextStartedService?.let { Robolectric.buildService(RingService::class.java, it).create().startCommand(0, 1) }
  }
  private fun opens(action: String = RingActivity.RING) {
    page = Robolectric.buildActivity(RingActivity::class.java, RingActivity.intent(app, action, ringer.desk.front!!.key)).setup()
    pass(1200)
  }
  /** Picture by picture, as a phone draws them. */
  private fun pass(ms: Long) { var rest = ms; while (rest > 0) { shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(minOf(rest, 16))); rest -= 16 } }
  private val front get() = ringer.desk.front
  private val rings get() = ringer.sound.voice.sounds
  private val root get() = page.get().window.decorView
  private val finished get() = page.get().isFinishing
  private fun all(view: View = root): List<View> = listOf(view) + ((view as? ViewGroup)?.let { g -> (0 until g.childCount).flatMap { all(g.getChildAt(it)) } } ?: emptyList())
  private fun words() = all().filterIsInstance<TextView>().filter { it.isShown && !it.text.isNullOrEmpty() }.map { it.text.toString().replace("\u200F", "") }
  private fun press(text: String) { all().filterIsInstance<TextView>().last { it.isShown && it.text.toString() == text }.performClick(); pass(650) }
  private val leaf get() = all().filterIsInstance<LeafView>().single()
  private fun touch(vararg way: Pair<Float, Float>, each: Long = 16) {
    val density = app.resources.displayMetrics.density; val at = IntArray(2).also(leaf::getLocationInWindow); val began = SystemClock.uptimeMillis()
    fun send(action: Int, p: Pair<Float, Float>) = MotionEvent.obtain(began, SystemClock.uptimeMillis(), action, at[0] + p.first * density, at[1] + p.second * density, 0).run { page.get().dispatchTouchEvent(this); recycle() }
    send(MotionEvent.ACTION_DOWN, way.first())
    way.drop(1).forEach { pass(each); send(MotionEvent.ACTION_MOVE, it) }
    send(MotionEvent.ACTION_UP, way.last()); pass(20)
  }
  /** The leaf's middle and its way up, in the units of its own view. */
  private fun lift(part: Float, each: Long = 16) = with(leaf.motion) {
    val x = width / 2; val y = cy + down; val way = down - place
    touch(*(0..10).map { x to y - way * part * it / 10 }.toTypedArray(), x to y - way * part, x to y - way * part, each = each)
  }

  /** The buttons that stand on the page, by the names that a device test finds them by. */
  private fun name(view: View) = if (view.id > 0) runCatching { view.resources.getResourceEntryName(view.id) }.getOrNull() else null
  private fun named() = all().filterIsInstance<Button>().filter { it.isShown && it.isEnabled }.associate { name(it) to it.text.toString() }

  @Test fun `what he can press on the page has a name of its own`() {
    arrives(); opens()
    assertEquals("nc_ring_leaf", name(leaf))
    assertEquals(mapOf("nc_ring_read" to "راجعه أولاً", "nc_ring_decline" to "أعتذر عنه"), named())
    press("أعتذر عنه"); assertEquals(mapOf("nc_ring_yes" to "نعم، أعتذر", "nc_ring_back" to "رجوع"), named())
    press("رجوع"); touch(leaf.width / 2f / app.resources.displayMetrics.density to with(leaf.motion) { cy + down }); pass(650)
    assertEquals(mapOf("nc_ring_yes" to "نعم، أقبله", "nc_ring_back" to "رجوع"), named())
    press("نعم، أقبله"); pass(600); assertEquals(mapOf("nc_ring_open" to "افتح الهاتف وابدأ", "nc_ring_later" to "لاحقاً"), named())
  }

  @Test fun `the keys of a keyboard light what they stand on, and never a rectangle around it`() {
    arrives(); opens()
    assertTrue(leaf.isFocusable)
    for (view in listOf<View>(leaf) + all().filterIsInstance<Button>()) assertFalse("${name(view)}", view.defaultFocusHighlightEnabled)
  }

  @Test fun `a locked phone shows the page and it says no more than it may`() {
    arrives(); opens()
    assertEquals(listOf("طلب سريع في المزة", "معك 4 طلبات في المنطقة نفسها", "بضعف أجرتك المعتادة"), words().take(3))
    assertTrue(words().containsAll(listOf("بقي لتقبل", "دقيقة", "انطلق قبل", "راجعه أولاً", "أعتذر عنه")))
    assertFalse(words().any { it.contains("30,000") || it.contains("3055") })
    assertTrue("the page is told to the ring", ringer.page && rings)
    assertTrue("the screen stays on", page.get().window.attributes.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0)
    assertEquals("طلب سريع في المزة", page.get().title)
  }

  /** Seen on a phone (29 December 2026): the edge ran through its clock at the top, and through the line for the gestures at the bottom. */
  @Test fun `the golden edge stands between the bars of the phone`() {
    arrives(); opens()
    val page = all().filterIsInstance<RingPage>().single(); val edge = all().filterIsInstance<EdgeView>().single()
    val top = 73; val bottom = 144 // three buttons at the bottom
    page.safe(0, top, 0, bottom); pass(100)
    assertTrue("below the clock: ${edge.line}", edge.line.top >= top && edge.line.top < top + 30)
    assertTrue("above the buttons: ${edge.line}", edge.line.bottom <= page.height - bottom && edge.line.bottom > page.height - bottom - 30)
  }

  @Test fun `the golden edge leaves the buttons their air`() = air()
  @Test @Config(qualifiers = "w360dp-h640dp-xxhdpi") fun `the golden edge leaves the buttons their air on a short phone`() = air()
  @Test @Config(qualifiers = "w320dp-h569dp-xxhdpi") fun `the golden edge leaves the buttons their air on a small phone`() = air()
  private fun air() {
    arrives(); opens()
    val density = app.resources.displayMetrics.density; val page = all().filterIsInstance<RingPage>().single(); val edge = all().filterIsInstance<EdgeView>().single()
    page.safe(0, (24 * density).toInt(), 0, (24 * density).toInt()); pass(400)
    // The line with four units of air on either side of it.
    val line = Path().also { wide -> Paint().apply { style = Paint.Style.STROKE; strokeWidth = (5 + 8) * density }
      .getFillPath(EdgeView::class.java.getDeclaredField("whole").apply { isAccessible = true }.get(edge) as Path, wide) }
    for (words in listOf("راجعه أولاً", "أعتذر عنه")) {
      val button = all().filterIsInstance<Button>().last { it.isShown && it.text.toString() == words }; val at = IntArray(2).also(button::getLocationInWindow)
      val r = minOf(27 * density, button.height / 2f); val s = 10 * density
      val shape = Path().apply { addRoundRect(RectF(at[0].toFloat(), at[1].toFloat(), at[0] + button.width.toFloat(), at[1] + button.height.toFloat()), floatArrayOf(r, r, r, r, r, r, s, s), Path.Direction.CW) }
      assertTrue(words, shape.op(line, Path.Op.INTERSECT) && shape.isEmpty)
    }
  }

  @Test fun `the amounts are said to a captain who shows them`() {
    CaptainPushService.setHideAmounts(app, false); lockShows(true)
    arrives(); opens()
    assertTrue(words().containsAll(listOf("30,000 ل.س", "أجرتك، بدل 15,000 في التوصيل العادي")))
  }
  @Test fun `a phone that hides private words on its lock hides the amounts there, as on the card`() {
    CaptainPushService.setHideAmounts(app, false); lockShows(false)
    arrives(); opens()
    assertFalse(words().toString(), words().any { it.contains("30,000") || it.contains("15,000") })
    lock.setKeyguardLocked(false); ringer.ask(front!!.key, Answer.DECLINE); ringer.ask(front!!.key, null); pass(600)
    assertTrue("the open phone is his", words().contains("30,000 ل.س"))
  }
  private fun lockShows(shown: Boolean) = Settings.Secure.putInt(app.contentResolver, "lock_screen_allow_private_notifications", if (shown) 1 else 0)

  @Test fun `lifting the leaf to the flower accepts, and nothing less does`() {
    arrives(); opens()
    lift(0.4f, each = 40); pass(1500)
    assertEquals(Stage.RINGS, front!!.stage); assertTrue(rings)
    lift(0.95f)
    assertFalse("the sound ends with his hand", rings)
    pass(700); assertEquals(Stage.TAKEN, front!!.stage)
    assertTrue(words().containsAll(listOf("صار الطلب معك", "افتح الهاتف وابدأ", "لاحقاً", "اسم الزبون وعنوانه يظهران بعد فتح الهاتف")))
    assertEquals(1, stub.asked.count { it.getString("action") == "offer_accept" })
    pass(20_000); assertFalse("he may read it as long as he likes", finished)
    press("لاحقاً"); assertTrue(finished)
  }

  @Test fun `a touch only asks, and the ring goes on under the question`() {
    arrives(); opens()
    with(leaf.motion) { touch(width / 2 to cy + down, width / 2 to cy + down) }; pass(400)
    assertEquals(Answer.ACCEPT, front!!.ask); assertTrue(rings)
    assertTrue(words().containsAll(listOf("تقبل هذا الطلب؟", "نعم، أقبله", "رجوع")))
    press("رجوع"); assertNull(front!!.ask); assertTrue(rings && words().contains("أو المسها"))
    leaf.performClick(); pass(650); press("نعم، أقبله"); pass(500)
    assertEquals(Stage.TAKEN, front!!.stage)
  }

  @Test fun `declining takes a second touch, and the page leaves by itself`() {
    arrives(); opens()
    press("أعتذر عنه"); assertTrue(rings && words().contains("تعتذر عن هذا الطلب؟"))
    press("نعم، أعتذر"); assertFalse(rings)
    pass(300); assertTrue(words().contains("اعتذرت عنه")); assertFalse(finished)
    pass(Stage.LEFT.lingers); assertTrue(finished)
  }

  @Test fun `a touch that was meant for something else is not an answer`() {
    arrives()
    page = Robolectric.buildActivity(RingActivity::class.java, RingActivity.intent(app, RingActivity.RING, front!!.key)).setup(); pass(60)
    val button = all().filterIsInstance<TextView>().last { it.text.toString() == "أعتذر عنه" }; val at = IntArray(2).also(button::getLocationInWindow)
    fun tap() { for (action in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) { MotionEvent.obtain(SystemClock.uptimeMillis(), SystemClock.uptimeMillis(), action, at[0] + 40f, at[1] + 40f, 0).run { page.get().dispatchTouchEvent(this); recycle() }; pass(30) } }
    tap(); assertNull(front!!.ask)
    pass(600); tap(); assertEquals(Answer.DECLINE, front!!.ask)
  }

  @Test fun `what has just come under his finger takes no touch`() {
    arrives(); opens(); stub.close()
    fun tap(words: String) { val button = all().filterIsInstance<Button>().last { it.isShown && it.text.toString() == words }; val at = IntArray(2).also(button::getLocationInWindow)
      for (action in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) { MotionEvent.obtain(SystemClock.uptimeMillis(), SystemClock.uptimeMillis(), action, at[0] + 40f, at[1] + 40f, 0).run { page.get().dispatchTouchEvent(this); recycle() }; pass(20) } }
    tap("أعتذر عنه"); pass(100)
    tap("رجوع"); assertEquals(Answer.DECLINE, front!!.ask)
    pass(400); tap("رجوع"); assertNull(front!!.ask)
  }
  /** Before: when the finger with the leaf went up first, the leaf jumped to the other one and was let go with it. */
  @Test fun `only the finger that took the leaf lifts it`() {
    arrives(); opens()
    val d = app.resources.displayMetrics.density; val view = IntArray(2).also(leaf::getLocationInWindow)
    val x = leaf.motion.width / 2; val low = with(leaf.motion) { cy + down }; val way = with(leaf.motion) { down - place }
    fun send(action: Int, index: Int, vararg at: Pair<Int, Float>) = MotionEvent.obtain(0, SystemClock.uptimeMillis(), action or (index shl MotionEvent.ACTION_POINTER_INDEX_SHIFT), at.size,
      at.map { MotionEvent.PointerProperties().apply { id = it.first; toolType = MotionEvent.TOOL_TYPE_FINGER } }.toTypedArray(),
      at.map { MotionEvent.PointerCoords().apply { this.x = view[0] + x * d; y = view[1] + it.second * d; pressure = 1f; size = 1f } }.toTypedArray(), 0, 0, 1f, 1f, 0, 0, 0, 0)
      .run { page.get().dispatchTouchEvent(this); recycle(); pass(30) }
    val high = low - way
    send(MotionEvent.ACTION_DOWN, 0, 0 to low); send(MotionEvent.ACTION_MOVE, 0, 0 to low - way * 0.2f)
    send(MotionEvent.ACTION_POINTER_DOWN, 1, 0 to low - way * 0.2f, 1 to high)
    repeat(8) { send(MotionEvent.ACTION_MOVE, 0, 0 to low - way * 0.2f, 1 to high) } // it rests there
    send(MotionEvent.ACTION_POINTER_UP, 0, 0 to low - way * 0.2f, 1 to high)
    send(MotionEvent.ACTION_MOVE, 0, 1 to high); send(MotionEvent.ACTION_MOVE, 0, 1 to high - 5); send(MotionEvent.ACTION_UP, 0, 1 to high - 5); pass(900)
    assertEquals(Stage.RINGS, front!!.stage); assertEquals(LeafMotion.Mode.HANG, leaf.motion.mode)
    // And a palm that rests on the screen does not keep him from accepting.
    send(MotionEvent.ACTION_DOWN, 0, 0 to low); send(MotionEvent.ACTION_POINTER_DOWN, 1, 0 to low, 1 to low + 20)
    for (k in 1..10) send(MotionEvent.ACTION_MOVE, 0, 0 to low - way * 0.095f * k, 1 to low + 20)
    send(MotionEvent.ACTION_MOVE, 0, 0 to low - way * 0.95f, 1 to low + 20); send(MotionEvent.ACTION_POINTER_UP, 0, 0 to low - way * 0.95f, 1 to low + 20)
    assertNotEquals(Stage.RINGS, front!!.stage)
  }
  @Test fun `a long touch on the leaf asks as a short one does`() {
    arrives(); opens()
    with(leaf.motion) { touch(width / 2 to cy + down, width / 2 to cy + down, each = 1500) }; pass(400)
    assertEquals(Answer.ACCEPT, front!!.ask); assertTrue(rings)
  }
  @Test fun `the button under his finger stays the same one when the minute ends`() {
    arrives(); opens(); pass(50_000); press("أعتذر عنه")
    fun yes() = all().filterIsInstance<Button>().single { it.isShown && it.text.toString() == "نعم، أعتذر" }
    val was = yes(); pass(10_000); assertEquals(Stage.WAITS, front!!.stage); assertSame(was, yes())
  }
  @Test fun `a screen reader hears the time in words and finds no dead leaf`() {
    arrives(); opens()
    fun reads(view: View) = view.importantForAccessibility != View.IMPORTANT_FOR_ACCESSIBILITY_NO
    assertTrue(reads(leaf)); assertTrue(all().any { it.contentDescription?.contains(Regex("بقي لتقبل 4 دقائق و\\d+")) == true })
    press("أعتذر عنه"); press("نعم، أعتذر"); pass(300); assertFalse(reads(leaf))
  }
  @Test fun `a phone that may not answer leads to the app`() {
    arrives(); opens(); reply = { 403 to """{"state":"refused"}""" }
    lift(0.95f); pass(900); assertEquals(Stage.REFUSED, front!!.stage)
    assertTrue(words().containsAll(listOf("افتح التطبيق", "حسناً")))
    lock.setKeyguardLocked(false); press("افتح التطبيق"); assertNotNull(shadowOf(page.get()).nextStartedActivity); assertTrue(finished)
  }

  @Test fun `opening the phone from the page goes to the order and the ring goes on`() {
    arrives(); opens()
    press("راجعه أولاً"); assertFalse("the lock is still there", finished); assertNull(shadowOf(page.get()).nextStartedActivity)
    unlocks()
    assertTrue(shadowOf(page.get()).nextStartedActivity.data.toString().endsWith("/captain?order=$order"))
    assertTrue(finished && rings)
  }
  /** He has given his number: the phone tells it to the page that asked for it. */
  private fun unlocks() { shadowOf(page.get().getSystemService(KeyguardManager::class.java)).setKeyguardLocked(false); pass(100) }

  /** Found by an independent reader (30 December 2026): while he typed his number the next offer took the page, and the phone opened that one. */
  @Test fun `opening the phone leads to the order that he chose, whatever came in between`() {
    arrives(); opens(); arrives(other, area = "كفرسوسة")
    lift(0.95f); pass(700); press("افتح الهاتف وابدأ"); pass(2500)
    assertTrue(words().contains("طلب سريع في كفرسوسة"))
    unlocks()
    assertTrue(shadowOf(page.get()).nextStartedActivity.data.toString().endsWith("/captain?order=$order"))
    assertTrue(finished && rings); assertEquals(other, front!!.offer.order)
  }

  @Test fun `on an open phone the card leads straight to the order`() {
    lock.setKeyguardLocked(false); arrives()
    page = Robolectric.buildActivity(RingActivity::class.java, RingActivity.intent(app, RingActivity.OPEN, front!!.key)).create()
    assertTrue(page.get().isFinishing)
    assertTrue(shadowOf(page.get()).nextStartedActivity.data.toString().endsWith("/captain?order=$order"))
    assertTrue(rings)
  }

  @Test fun `after its minute the page folds into its card, unless he is busy with it`() {
    arrives(); opens()
    pass(minute); assertFalse(rings); assertTrue(finished)
    page.pause().stop(); assertFalse(ringer.page)
    ringer.clear(); arrives(other); opens()
    pass(50_000); press("أعتذر عنه"); pass(10_000)
    assertEquals(Stage.WAITS, front!!.stage); assertFalse(finished)
    assertTrue("the question he reads is still there", words().contains("تعتذر عن هذا الطلب؟"))
  }

  /** Seen on a phone that does not let the app open the page (29 December 2026): he touched the card near the end of the minute, and the page closed before he could answer. */
  @Test fun `the page that he opened himself stays when the minute ends`() {
    arrives(); pass(55_000); opens(RingActivity.OPEN)
    pass(6000); assertEquals(Stage.WAITS, front!!.stage); assertFalse(rings); assertFalse(finished)
    pass(30_000); ringer.wake(); assertFalse("as long as he looks at it", finished)
    press("أعتذر عنه"); press("نعم، أعتذر"); pass(300); assertEquals(Stage.LEFT, front!!.stage)
  }

  @Test fun `the page stays with whoever has touched it, and folds when the phone goes dark`() {
    arrives(); opens(); press("أعتذر عنه"); press("رجوع"); pass(minute)
    assertEquals(Stage.WAITS, front!!.stage); assertFalse(finished)
    shadowOf(app.getSystemService(PowerManager::class.java)).turnScreenOn(false); page.pause().stop(); assertTrue(finished)
  }

  @Test fun `a page he opened again by touching the card is in his hand`() {
    arrives(); opens(); pass(50_000); page.newIntent(RingActivity.intent(app, RingActivity.OPEN, front!!.key)); pass(10_000)
    assertEquals(Stage.WAITS, front!!.stage); assertFalse(finished)
  }

  @Test fun `an order taken back while he looks says why, and offers nothing more to press`() {
    arrives(); opens()
    ringer.hear(mapOf("kind" to "express_ring_end", "order_id" to order, "until" to "${front!!.offer.until}", "why" to "withdrawn")); pass(900)
    assertTrue(words().containsAll(listOf("سُحب هذا الطلب", "حسناً")))
    assertFalse(words().contains("أعتذر عنه") || words().contains("بقي لتقبل") || rings)
    lift(0.95f); assertEquals(Stage.GONE, front!!.stage)
    press("حسناً"); assertTrue(finished)
  }

  @Test fun `an answer that did not arrive gives him the leaf back`() {
    arrives(); opens(); stub.close()
    lift(0.95f); pass(400); assertTrue(words().contains("يصل قبولك"))
    pass(6000); assertEquals(Stage.OFFLINE, front!!.stage)
    assertTrue(words().containsAll(listOf("لا يوجد اتصال", "أعتذر عنه")))
    assertEquals(LeafMotion.Mode.HANG, leaf.motion.mode)
  }

  @Test fun `an unknown result offers only to look again`() {
    arrives(); opens(); reply = { null }
    lift(0.95f); pass(14_000); assertEquals(Stage.UNKNOWN, front!!.stage)
    assertTrue(words().contains("تحقّق من النتيجة")); assertFalse(words().contains("أعتذر عنه"))
    all().filterIsInstance<Button>().last { it.isShown }.performClick(); pass(400)
    assertTrue(words().toString(), words().contains("نتحقق الآن")); assertFalse(words().toString(), words().contains("تحقّق من النتيجة"))
    pass(2500); assertTrue(words().toString(), words().containsAll(listOf("لم يصل ردّ بعد. حاول مرة أخرى.", "تحقّق من النتيجة")))
    reply = { 200 to """{"ok":true,"state":"accepted"}""" }
    press("تحقّق من النتيجة"); pass(500); assertTrue(words().contains("صار الطلب معك"))
  }

  @Test fun `a second offer rings on the same page after the first has ended`() {
    arrives(); opens(); arrives(other, area = "كفرسوسة")
    press("أعتذر عنه"); press("نعم، أعتذر"); pass(2500)
    assertFalse(finished); assertTrue(rings && words().contains("طلب سريع في كفرسوسة"))
  }

  /** Found by an independent reader (30 December 2026): «لاحقاً» closed the page over the next offer, just as it began to ring. */
  @Test fun `putting an answered order down shows the next offer that rings`() {
    arrives(); opens(); arrives(other, area = "كفرسوسة")
    lift(0.95f); pass(700); assertEquals(Stage.TAKEN, front!!.stage)
    press("لاحقاً"); assertFalse(finished)
    assertTrue(rings && words().contains("طلب سريع في كفرسوسة"))
  }

  private val card get() = shadowOf(app.getSystemService(NotificationManager::class.java)).allNotifications.single { it.channelId.startsWith("express_ring") }
  /** The phone shows this card at the top, over whatever stands there. */
  private val alerts get() = card.groupAlertBehavior != Notification.GROUP_ALERT_SUMMARY && card.flags and Notification.FLAG_ONLY_ALERT_ONCE == 0

  @Test fun `the card of a second offer does not cover the page that shows it, and comes when he folds the page`() {
    arrives(); opens(); arrives(other, area = "كفرسوسة")
    press("أعتذر عنه"); press("نعم، أعتذر"); pass(2500)
    assertTrue(words().contains("طلب سريع في كفرسوسة"))
    assertEquals("silent", Notification.GROUP_ALERT_SUMMARY, card.groupAlertBehavior)
    page.get().finish(); page.pause().stop()
    assertTrue(alerts && rings); assertNotNull("and stays in sight until he answers", card.fullScreenIntent)
  }

  @Test fun `the question he reads is not taken from him by the next offer`() {
    arrives(); opens(); pass(20_000); arrives(other, area = "كفرسوسة")
    pass(36_000); press("أعتذر عنه"); pass(4000)
    assertEquals(Stage.WAITS, front!!.stage); assertTrue(words().contains("تعتذر عن هذا الطلب؟"))
    press("نعم، أعتذر"); pass(2500)
    assertTrue(rings && words().contains("طلب سريع في كفرسوسة"))
  }

  @Test fun `a finger on the leaf keeps the first offer before him`() {
    arrives(); opens(); arrives(other, area = "كفرسوسة"); pass(56_000)
    with(leaf.motion) { touch(width / 2 to cy + down, width / 2 to cy + down - 8, each = 4000) }
    assertEquals(Stage.WAITS to order, front!!.stage to front!!.offer.order)
    pass(RingDesk.BUSY); assertTrue(rings && words().contains("طلب سريع في كفرسوسة"))
  }

  @Test fun `whoever opens something else from the page sees the card over it`() {
    arrives(); opens(); lock.setKeyguardLocked(false)
    page.pause().stop(); assertFalse(alerts)
    pass(700); assertTrue(alerts && rings)
  }

  @Test fun `a page that only blinks while the phone wakes shows no card`() {
    arrives(); opens(); page.pause().stop(); pass(300); page.restart().start(); pass(700)
    assertFalse(alerts)
  }

  @Test fun `a phone that he switched dark waits with its page and shows no card`() {
    arrives(); opens(); shadowOf(app.getSystemService(PowerManager::class.java)).turnScreenOn(false)
    page.pause().stop(); pass(700)
    assertFalse(alerts); assertTrue(rings)
  }

  @Test fun `a trial says that it is one`() {
    assertTrue(ringer.tryOut(0)); shadowOf(app).nextStartedService?.let { Robolectric.buildService(RingService::class.java, it).create().startCommand(0, 1) }; pass(50)
    opens(RingActivity.OPEN)
    assertTrue(words().containsAll(listOf("تجربة الرنين", "أعتذر عنه"))); assertFalse(words().contains("راجعه أولاً"))
    lift(0.95f); pass(900); assertTrue(words().containsAll(listOf("وصلك الرنين", "تم"))); assertTrue(stub.asked.isEmpty())
  }

  @Test fun `without motion everything is there at once and still rings`() {
    ringer.store.still = true
    arrives(); page = Robolectric.buildActivity(RingActivity::class.java, RingActivity.intent(app, RingActivity.RING, front!!.key)).setup(); pass(20)
    assertEquals(LeafMotion.Mode.HANG, leaf.motion.mode); pass(5000); assertEquals(0f, leaf.motion.a, 0f); assertTrue(rings)
    lift(0.95f); assertEquals(LeafMotion.Mode.IN, leaf.motion.mode)
  }

  @Test fun `the back of the phone folds it and the card is seen`() {
    arrives(); opens()
    page.get().finish(); page.pause().stop()
    assertTrue(rings && !ringer.page); assertEquals(Stage.RINGS, front!!.stage)
  }

  /** Every word and every button is whole on small phones with large letters, and the leaf has its room, or a button in its place. */
  private fun everythingFits(large: Float) {
    CaptainPushService.setHideAmounts(app, false); lockShows(true); ringer.store.letters = large
    arrives(area = "مساكن برزة مسبقة الصنع"); opens()
    for (step in 0..2) {
      val room = all().first { it is RingPage }; val out = IntArray(2)
      all().filter { it.isShown && (it is TextView || it is LeafView) && it.height > 0 }.forEach {
        it.getLocationInWindow(out)
        val what = "${(it as? TextView)?.text ?: "leaf"} at ${out[0]},${out[1]} ${it.width}x${it.height}"
        assertTrue(what, out[0] >= 0 && out[1] >= 0 && out[0] + it.width <= room.width && out[1] + it.height <= room.height)
        if (it is TextView) { assertTrue("$what is cut", it.layout.height <= it.height - it.totalPaddingTop - it.totalPaddingBottom + 2)
          assertTrue("$what is shortened", (0 until it.layout.lineCount).all { n -> it.layout.getEllipsisCount(n) == 0 && it.layout.getLineMax(n) <= it.width + 1 }) }
      }
      assertTrue("the time that is left is always there", words().any { Regex("4:\\d\\d").containsMatchIn(it) })
      when (step) { 0 -> press("أعتذر عنه"); 1 -> { press("رجوع"); leaf.performClick(); pass(400) } }
    }
  }
  @Test @Config(qualifiers = "w320dp-h569dp-xhdpi") fun `a small phone`() = everythingFits(1f)
  @Test @Config(qualifiers = "w320dp-h569dp-xhdpi") fun `a small phone with large letters`() = everythingFits(1.5f)
  @Test @Config(qualifiers = "w360dp-h640dp-xhdpi") fun `a short phone with large letters`() = everythingFits(1.5f)
  @Test @Config(qualifiers = "w800dp-h1280dp-xhdpi") fun `a tablet`() = everythingFits(1.15f)
}
