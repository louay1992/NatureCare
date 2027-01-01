package net.naturecare.captain.installer.ring

import android.content.Context
import android.media.AudioManager
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RingSoundTest {
  private val context: Context = RuntimeEnvironment.getApplication()
  private val normal = AudioManager.RINGER_MODE_NORMAL; private val silent = AudioManager.RINGER_MODE_SILENT; private val shakes = AudioManager.RINGER_MODE_VIBRATE

  @Test fun ringsOnASilentPhoneUnlessHeSwitchedThatOff() {
    for (quiet in listOf(silent, shakes)) {
      assertEquals(Voice(sounds = true, shakes = true), Voice.of(overSilent = true, shake = true, ringer = quiet, undisturbed = false, call = false))
      assertEquals(Voice(sounds = false, shakes = true), Voice.of(overSilent = false, shake = true, ringer = quiet, undisturbed = false, call = false))
    }
    assertEquals("do not disturb is the same", Voice(true, true), Voice.of(true, true, normal, undisturbed = true, call = false))
    assertEquals(Voice(false, true), Voice.of(false, true, normal, undisturbed = true, call = false))
    assertEquals(Voice(true, false), Voice.of(true, shake = false, ringer = normal, undisturbed = false, call = false))
  }
  @Test fun shakesWhereItCannotSound() {
    assertEquals("in a call it never rings in his ear", Voice(false, true), Voice.of(true, true, normal, false, call = true))
    assertEquals("and without the sound the shaking is all there is", Voice(false, true), Voice.of(true, shake = false, ringer = normal, undisturbed = false, call = true))
    assertEquals(Voice(false, true), Voice.of(overSilent = false, shake = false, ringer = silent, undisturbed = false, call = false))
  }
  /** The files are what the phone repeats for a minute, so what is true of one turn is true of the minute. */
  @Test fun everyToneRepeatsWithoutAGap() {
    for (tone in Tone.entries) {
      val wave = tone.wave(context).let { ByteBuffer.wrap(it).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().run { ShortArray(remaining()).also(::get) } }
      assertEquals("$tone length", tone.length * Tone.RATE / 1000, wave.size.toLong())
      assertEquals("$tone shakes as long as it sounds", tone.length, tone.buzz.sum())
      val top = wave.maxOf { abs(it.toInt()) }
      assertTrue("$tone is as strong as it can be without breaking: $top", top in 29000..32500)
      assertTrue("$tone joins its end to its beginning", abs(wave.first() - wave.last()) < 200)
      // The longest quiet stretch, also across the seam.
      val step = Tone.RATE / 100; val loud = (wave + wave).toList().chunked(step) { part -> part.maxOf { abs(it.toInt()) } > 900 }
      var run = 0; val longest = loud.maxOf { if (it) 0.also { run = 0 } else { run++; run } }
      assertTrue("$tone is never quiet for long: ${longest * 10} ms", longest * 10 < 450)
    }
  }
  @Test fun beatsFallWhereThePhoneShakes() {
    for (tone in Tone.entries) {
      var at = 0L; val starts = tone.buzz.mapIndexedNotNull { i, ms -> (at.takeIf { i % 2 == 1 }).also { at += ms } }
      assertTrue("$tone", tone.beats.all { it in starts })
    }
  }
  @Test fun itsStrengthGrowsForFourSeconds() {
    assertEquals(0.2f, RingSound.strength(0), 0.001f)
    assertEquals(0.6f, RingSound.strength(2000), 0.001f)
    assertEquals(1f, RingSound.strength(4000), 0.001f)
    assertEquals(1f, RingSound.strength(60_000), 0.001f)
  }
}
