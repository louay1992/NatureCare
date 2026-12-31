package net.naturecare.captain.installer.ring

import net.naturecare.captain.installer.ring.LeafMotion.Mode
import org.junit.Assert.*
import org.junit.Test
import kotlin.math.abs

/** The golden leaf under the flower: it hangs, swings with the tone, follows the finger, and only a lift near enough is a yes. */
class RingLeafTest {
  private var landed = 0
  private val leaf = LeafMotion { landed++ }.apply { lay(346f, 440f); hang() }
  /** Runs [seconds] of the page at sixty pictures a second. */
  private fun LeafMotion.run(seconds: Float) { repeat((seconds * 60).toInt()) { step(1 / 60f) } }

  @Test fun `the flower and the leaf fit the room between the words on every phone`() {
    for ((w, b) in listOf(346f to 440f, 284f to 190f, 316f to 250f, 356f to 560f, 440f to 900f)) with(LeafMotion()) {
      lay(w, b); hang()
      assertTrue("$w x $b", cy - flower / 2 >= 0 && cy + down + high / 2 <= b + 0.5f)
      assertTrue("beside it is room for the time", w / 2 - wide / 2 >= 90)
    }
  }

  @Test fun `each strong note swings it, never wildly, and it comes to rest`() {
    var most = 0f
    for (k in 0 until 40) { leaf.strike(k); repeat(55) { leaf.step(1 / 60f); most = maxOf(most, abs(leaf.a)) } }
    assertTrue("it swings: $most", most in 0.08f..0.26f)
    leaf.run(9f)
    assertEquals(0f, leaf.a, 0f)
    assertFalse("a page at rest draws nothing", leaf.step(1 / 60f))
  }

  @Test fun `it stays under the finger where it was taken`() {
    leaf.grab(); leaf.move(30f, -20f)
    assertEquals(30f, leaf.x, 0.01f); assertEquals(leaf.down - 20, leaf.y, 0.01f)
    leaf.move(400f, 300f)
    assertTrue("it resists at the edge", leaf.x < 346 * 0.3f + 120 && leaf.y < leaf.down + 150)
  }

  @Test fun `lifted into its place it says yes, once`() {
    leaf.grab(); leaf.move(4f, -(leaf.down - leaf.place) * 0.9f)
    assertTrue("the flower draws it in", leaf.inPlace)
    assertTrue(leaf.release(0f, 0f))
    assertEquals(Mode.FLY, leaf.mode)
    leaf.run(1.5f)
    assertEquals(Mode.IN, leaf.mode); assertEquals(1, landed)
    assertEquals(leaf.place, leaf.y, 0.01f)
    leaf.grab(); assertEquals("it is no longer to be taken", Mode.IN, leaf.mode)
  }

  @Test fun `let go half way it goes home, and a quick throw is enough`() {
    val way = leaf.down - leaf.place
    leaf.grab(); leaf.move(0f, -way * 0.4f)
    assertFalse(leaf.release(0f, 0f))
    leaf.run(2f)
    assertEquals(Mode.HANG, leaf.mode); assertEquals(leaf.down, leaf.y, 1f); assertEquals(0, landed)
    leaf.grab(); leaf.move(0f, -way * 0.3f)
    assertTrue(leaf.release(0f, -900f))
  }

  @Test fun `thrown aside, or down, it is not a yes`() {
    val way = leaf.down - leaf.place
    leaf.grab(); leaf.move(170f, -way * 0.6f); assertFalse(leaf.release(900f, -200f)); leaf.run(2f)
    leaf.grab(); leaf.move(0f, 60f); assertFalse(leaf.release(0f, 1200f)); leaf.run(2f)
    leaf.grab(); leaf.move(0f, -way * 0.9f); leaf.cancel(); leaf.run(2f)
    assertEquals(Mode.HANG, leaf.mode); assertEquals(0, landed)
  }

  @Test fun `it can be taken again on its way back`() {
    leaf.grab(); leaf.move(0f, -60f); leaf.release(0f, 0f); leaf.run(0.1f)
    val y = leaf.y
    leaf.grab(); leaf.move(0f, 0f)
    assertEquals(y, leaf.y, 0.01f); assertEquals(Mode.DRAG, leaf.mode)
  }

  @Test fun `it drops out of the flower to the end of its thread`() {
    leaf.drop()
    assertEquals(leaf.place, leaf.y, 0.01f)
    leaf.run(0.2f); assertTrue(leaf.y > leaf.place)
    leaf.run(1.5f); assertEquals(Mode.HANG, leaf.mode); assertEquals(leaf.down, leaf.y, 1f)
  }

  @Test fun `declined it falls out of sight, and an answer that failed brings it back`() {
    leaf.fall(); leaf.run(0.3f); assertTrue(leaf.alpha in 0.01f..0.99f)
    leaf.run(0.5f); assertEquals(0f, leaf.alpha, 0f); assertEquals(Mode.OUT, leaf.mode)
    val other = LeafMotion().apply { lay(346f, 440f); hang(); take(0f, 0f); run(1f) }
    other.back(0f, 0f); other.run(2f); assertEquals(Mode.HANG, other.mode); assertEquals(1f, other.s, 0.01f)
  }

  @Test fun `without motion it is where it belongs at once`() {
    leaf.still = true
    leaf.strike(0); assertFalse(leaf.step(1 / 60f))
    leaf.drop(); assertEquals(Mode.HANG, leaf.mode); assertEquals(leaf.down, leaf.y, 0.01f)
    leaf.take(0f, 0f); assertEquals(Mode.IN, leaf.mode); assertEquals(1, landed)
    leaf.back(0f, 0f); assertEquals(Mode.HANG, leaf.mode)
  }

  @Test fun `a turned or larger window keeps it where it was in its way`() {
    leaf.lay(346f, 300f); assertEquals(leaf.down, leaf.y, 0.01f)
    leaf.take(0f, 0f); leaf.run(1f); leaf.lay(346f, 440f); assertEquals(leaf.place, leaf.y, 0.01f)
  }
}
