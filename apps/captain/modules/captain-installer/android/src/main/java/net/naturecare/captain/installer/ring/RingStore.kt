package net.naturecare.captain.installer.ring

import android.content.Context
import android.content.SharedPreferences
import android.provider.Settings

/** How this phone rings, as the captain chose it, and the offers that wait, so that neither is lost when the system ends the app. */
class RingStore(private val context: Context) {
  private val prefs = context.getSharedPreferences("express-ring-v1", Context.MODE_PRIVATE)
  private fun write(change: SharedPreferences.Editor.() -> Unit) = prefs.edit().apply(change).apply()

  var tone: Tone
    get() = Tone.of(prefs.getString("tone", null))
    set(value) = write { putString("tone", value.id) }
  var overSilent: Boolean
    get() = prefs.getBoolean("over_silent", true)
    set(value) = write { putBoolean("over_silent", value) }
  var shake: Boolean
    get() = prefs.getBoolean("shake", true)
    set(value) = write { putBoolean("shake", value) }
  /** How the app looks to him: the page over the lock follows its letters, its stillness and its theme for the sun. */
  var letters: Float
    get() = prefs.getFloat("letters", 1f)
    set(value) = write { putFloat("letters", value) }
  var still: Boolean
    get() = prefs.getBoolean("still", false)
    set(value) = write { putBoolean("still", value) }
  var plain: Boolean
    get() = prefs.getBoolean("plain", false)
    set(value) = write { putBoolean("plain", value) }
  /** The last trial he answered, by the phone's clock. */
  var triedAt: Long
    get() = prefs.getLong("tried_at", 0)
    set(value) = write { putLong("tried_at", value) }

  /** The offers count their time from the start of the phone, so they are of no use after the next one. */
  private val boot get() = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, 0)
  fun keep(desk: RingDesk) = write { putInt("boot", boot); putString("desk", desk.save()) }
  fun recall(desk: RingDesk) { if (prefs.getInt("boot", -1) == boot) prefs.getString("desk", null)?.let(desk::restore) }
}
