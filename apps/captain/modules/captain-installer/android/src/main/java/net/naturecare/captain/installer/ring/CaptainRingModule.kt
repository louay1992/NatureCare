package net.naturecare.captain.installer.ring

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Hands [RingBridge] to the app. The app is told only when something it shows has changed. */
class CaptainRingModule : Module() {
  private val context: Context get() = requireNotNull(appContext.reactContext).applicationContext
  private var bridge: RingBridge? = null
  private fun ring() = bridge ?: RingBridge(context).also { bridge = it }
  private var told: Map<String, Any?>? = null
  private val watch: () -> Unit = {
    val state = bridge?.state()
    val shown = state?.minus("left")
    if (shown != told) { told = shown; sendEvent(CHANGED, mapOf("ring" to state)) }
  }

  override fun definition() = ModuleDefinition {
    Name("CaptainRing")
    Events(CHANGED)
    AsyncFunction("watch") { Ringer.get(context).watchers += watch; ring().state().also { told = it?.minus("left") } }.runOnQueue(Queues.MAIN)
    /**
     * The app has a card of its own before his eyes, so the phone's card stays back. A window of the app, the keyboard's choices or the phone's
     * own panel may lie over that card, and then the phone shows its own again. [shows]: one of those windows shows the offer itself.
     */
    AsyncFunction("inside") { open: Boolean, shows: Boolean ->
      Ringer.get(context).inside = open && appContext.currentActivity.let { it != null && (shows || it.hasWindowFocus()) }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("carry") { order: String, begins: Boolean -> ring().carry(order, begins) }.runOnQueue(Queues.MAIN)
    AsyncFunction("ask") { key: String, answer: String? -> ring().ask(key, answer) }.runOnQueue(Queues.MAIN)
    AsyncFunction("answer") { key: String, answer: String -> ring().answer(key, answer) }.runOnQueue(Queues.MAIN)
    AsyncFunction("check") { key: String -> Ringer.get(context).check(key) }.runOnQueue(Queues.MAIN)
    AsyncFunction("dismiss") { key: String -> Ringer.get(context).dismiss(key) }.runOnQueue(Queues.MAIN)
    AsyncFunction("settle") { order: String, state: String -> Ringer.get(context).settle(order, state) }.runOnQueue(Queues.MAIN)

    AsyncFunction("choices") { ring().choices() }.runOnQueue(Queues.MAIN)
    AsyncFunction("choose") { change: Map<String, Any?> -> ring().run { choose(change); choices() } }.runOnQueue(Queues.MAIN)
    AsyncFunction("look") { letters: Double, still: Boolean, plain: Boolean -> ring().look(letters, still, plain) }.runOnQueue(Queues.MAIN)
    AsyncFunction("hear") { tone: String -> ring().hear(tone) }.runOnQueue(Queues.MAIN)
    AsyncFunction("quiet") { ring().quiet() }.runOnQueue(Queues.MAIN)
    AsyncFunction("tryOut") { delay: Double -> ring().tryOut(delay) }.runOnQueue(Queues.MAIN)
    AsyncFunction("stopTrial") { ring().stopTrial() }.runOnQueue(Queues.MAIN)

    AsyncFunction("ready") { ring().ready() }.runOnQueue(Queues.MAIN)
    AsyncFunction("fix") { what: String ->
      val from = appContext.currentActivity
      ring().fix(what) { if (from != null) from.startActivity(it) else context.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }.runOnQueue(Queues.MAIN)

    // The phone shows its own card the moment the app is left. The app comes forward again by itself, once its card stands there.
    OnActivityEntersBackground { onMain { bridge?.quiet(); Ringer.get(context).inside = false } }
    OnDestroy { val gone = watch; onMain { Ringer.shared?.run { watchers -= gone; inside = false }; bridge?.quiet() } }
  }
  private fun onMain(work: () -> Unit) { if (Looper.myLooper() == Looper.getMainLooper()) work() else Handler(Looper.getMainLooper()).post(work) }

  private companion object { const val CHANGED = "onRing" }
}
