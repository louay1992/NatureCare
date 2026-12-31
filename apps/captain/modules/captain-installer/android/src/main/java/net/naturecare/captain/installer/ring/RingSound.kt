package net.naturecare.captain.installer.ring

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import net.naturecare.captain.installer.R
import net.naturecare.diagnostics.NativeDiagnostics

/** The three tones of the approved design. Each file holds one whole turn of its melody, so it repeats without a seam.
 *  [beats] are the strong notes and [buzz] the shaking that falls on them, both in milliseconds from the start of a turn. */
enum class Tone(val id: String, private val raw: Int, val length: Long, val beats: List<Long>, val buzz: List<Long>) {
  BLOOM("bloom", R.raw.nc_ring_bloom, 1820, listOf(0, 910), listOf(0, 260, 70, 180, 400, 260, 70, 180, 400)),
  BELL("bell", R.raw.nc_ring_bell, 1500, listOf(0, 600), listOf(0, 260, 70, 180, 90, 260, 70, 180, 390)),
  BEAT("beat", R.raw.nc_ring_beat, 1120, listOf(0, 620), listOf(0, 260, 70, 180, 110, 240, 60, 160, 40));

  /** The samples as the phone wants them: 16 bits each, the low byte first. */
  fun wave(context: Context): ByteArray = context.resources.openRawResource(raw).use { it.readBytes() }.let { it.copyOfRange(HEADER, it.size) }
  companion object {
    const val RATE = 24_000
    private const val HEADER = 44
    fun of(id: String?) = entries.find { it.id == id } ?: BLOOM
  }
}

/** What the phone does while it rings: whether it is heard, and whether it shakes. */
data class Voice(val sounds: Boolean, val shakes: Boolean) {
  companion object {
    /** It rings over a silent phone and over «do not disturb» too (the owner, 29 December 2026), unless the captain switched that off. In a
     *  call it never rings in his ear. Where it is not heard it shakes, whatever he chose: nothing else would tell him. */
    fun of(overSilent: Boolean, shake: Boolean, ringer: Int, undisturbed: Boolean, call: Boolean): Voice {
      val sounds = !call && (overSilent || (ringer == AudioManager.RINGER_MODE_NORMAL && !undisturbed))
      return Voice(sounds, shake || !sounds)
    }
  }
}

/** The sound and the shaking of the ring. It asks once a second whether a call has begun or ended, and goes on accordingly. */
class RingSound(context: Context) {
  private val context = context.applicationContext
  private val audio = context.getSystemService(AudioManager::class.java)
  private val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= 31) context.getSystemService(VibratorManager::class.java)?.defaultVibrator
    else context.getSystemService(Vibrator::class.java)
  private val main = Handler(Looper.getMainLooper())
  private var tone: Tone? = null
  private var overSilent = true
  private var shake = true
  private var track: AudioTrack? = null
  private var shaking = false
  private var focus: AudioFocusRequest? = null
  private var began = 0L
  /** When the first strong note of this ring is struck, on the phone's running time: the page moves with it. */
  var beat = 0L; private set
  val voice get() = Voice(track != null, shaking)
  /** How strong it is now, from 0 to 1. */
  val level get() = if (track == null) 0f else strength(SystemClock.elapsedRealtime() - began)

  /** [age]: how long the phone has been ringing by now. What goes on after the phone's own notice does not begin gently once more, and a tone that
   *  he only listens to is at its whole strength from the first note. */
  fun start(tone: Tone, overSilent: Boolean, shake: Boolean, age: Long) {
    if (this.tone == tone && this.overSilent == overSilent && this.shake == shake) return
    stop()
    this.tone = tone; this.overSilent = overSilent; this.shake = shake
    val now = SystemClock.elapsedRealtime()
    began = now - age; beat = now + LATENCY
    turn.run()
  }

  fun stop() {
    main.removeCallbacks(turn); main.removeCallbacks(grow)
    tone = null; beat = 0
    quiet(); still()
  }

  private fun voice(overSilent: Boolean, call: Boolean): Voice {
    val filter = context.getSystemService(NotificationManager::class.java)?.currentInterruptionFilter ?: NotificationManager.INTERRUPTION_FILTER_ALL
    return Voice.of(overSilent, shake, audio?.ringerMode ?: AudioManager.RINGER_MODE_NORMAL, undisturbed = filter > NotificationManager.INTERRUPTION_FILTER_ALL, call)
  }
  /** Whether a ring may be heard as he has set his phone now. In a call the phone itself keeps its notices low. */
  fun heard(overSilent: Boolean) = voice(overSilent, call = false).sounds

  private val turn = object : Runnable { override fun run() {
    val tone = tone ?: return
    val voice = voice(overSilent, call = (audio?.mode ?: AudioManager.MODE_NORMAL) != AudioManager.MODE_NORMAL)
    val fresh = voice.sounds && track?.playState != AudioTrack.PLAYSTATE_PLAYING
    if (fresh) { quiet(); sound(tone) } else if (!voice.sounds) quiet()
    // Sound and shaking begin on the same note.
    if (voice.shakes && (!shaking || fresh)) shake(tone) else if (!voice.shakes) still()
    if (fresh) beat = SystemClock.elapsedRealtime() + LATENCY
    main.postDelayed(this, 1000)
  } }

  private fun sound(tone: Tone) {
    // An alarm is heard on a silent phone. Otherwise it is a ringtone like any other, and the phone's own rules hold.
    val attributes = AudioAttributes.Builder().setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .setUsage(if (overSilent) AudioAttributes.USAGE_ALARM else AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build()
    try {
      val wave = tone.wave(context)
      val track = AudioTrack.Builder().setAudioAttributes(attributes).setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(wave.size)
        .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(Tone.RATE)
          .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build()).build()
      track.write(wave, 0, wave.size)
      track.setLoopPoints(0, wave.size / 2, -1)
      this.track = track
      grow.run()
      focus(attributes)
      track.play()
    } catch (problem: RuntimeException) { NativeDiagnostics.capture(problem, "ring.sound"); quiet() }
  }
  private val grow = object : Runnable { override fun run() {
    val at = SystemClock.elapsedRealtime() - began
    track?.setVolume(strength(at)) ?: return
    if (at < GROWS) main.postDelayed(this, 50)
  } }
  private fun quiet() {
    main.removeCallbacks(grow)
    val old = track ?: return
    track = null
    try { old.setVolume(0f); old.pause(); old.flush() } catch (_: IllegalStateException) { }
    old.release()
    unfocus()
  }

  private fun shake(tone: Tone) {
    val pattern = tone.buzz.toLongArray()
    val alarm = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    try {
      when {
        Build.VERSION.SDK_INT >= 33 -> vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 1), VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        Build.VERSION.SDK_INT >= 26 -> @Suppress("DEPRECATION") vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 1), alarm)
        else -> @Suppress("DEPRECATION") vibrator?.vibrate(pattern, 1, alarm)
      }
      shaking = true
    } catch (problem: RuntimeException) { NativeDiagnostics.capture(problem, "ring.shake") }
  }
  private fun still() { if (shaking) { shaking = false; vibrator?.cancel() } }

  /** Music gives way while it rings, and comes back after it. */
  private fun focus(attributes: AudioAttributes) {
    if (Build.VERSION.SDK_INT >= 26) focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attributes)
      .setOnAudioFocusChangeListener { }.build().also { audio?.requestAudioFocus(it) }
    else @Suppress("DEPRECATION") audio?.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
  }
  private fun unfocus() {
    if (Build.VERSION.SDK_INT >= 26) focus?.let { audio?.abandonAudioFocusRequest(it) } else @Suppress("DEPRECATION") audio?.abandonAudioFocus(null)
    focus = null
  }

  companion object {
    const val GROWS = 4000L
    /** About how long a phone takes to be heard after it was told to sound. */
    private const val LATENCY = 60L
    /** It begins gently and is at its full strength after four seconds: it does not startle him, and is not missed. */
    fun strength(at: Long) = (0.2f + 0.8f * at / GROWS).coerceIn(0.2f, 1f)
  }
}
