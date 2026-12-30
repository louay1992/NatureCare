package net.naturecare.captain.installer.ring

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper

/** The buttons of the card, a card that was swept away, and the alarm. Only this app can send them. */
class RingReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val ringer = Ringer.get(context)
    val key = intent.data?.schemeSpecificPart.orEmpty()
    when (intent.action) {
      RingNotices.ACCEPT -> ringer.answer(key, Answer.ACCEPT)
      RingNotices.ASK -> ringer.ask(key, Answer.DECLINE)
      RingNotices.DECLINE -> ringer.answer(key, Answer.DECLINE)
      RingNotices.BACK -> ringer.ask(key, null)
      RingNotices.CHECK -> ringer.check(key)
      RingNotices.LATER -> ringer.dismiss(key)
      RingNotices.SWEPT -> ringer.swept()
      RingNotices.WAKE -> ringer.wake()
    }
    // Without the service the phone may stop the app as soon as this returns, with his answer still on its way.
    if (!ringer.served && ringer.desk.front?.stage == Stage.SENDS) goAsync()?.let { Handler(Looper.getMainLooper()).postDelayed(it::finish, 9000) }
  }
}
