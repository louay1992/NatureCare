package net.naturecare.captain.installer.ring

import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RingOfferTest {
  private val id = "00000000-0000-4000-8000-0000000000aa"
  /** What _shared/express-ring.ts sends, word for word. */
  private val message = mapOf("kind" to "express_ring", "order_id" to id, "now" to "1000000", "until" to "1300000", "start" to "1900000",
    "number" to "3055", "area" to "المزة", "base" to "15000", "fee" to "30000", "factor" to "2", "near" to "4", "active" to "6",
    "binding_id" to "b", "app_scope" to "captain")
  private fun read(wall: Long, elapsed: Long = 50, data: Map<String, String> = message) = RingOffer.read(data, wall, elapsed)

  @Test fun readsWhatTheServerSends() {
    val offer = read(wall = 1_002_000)!!
    assertEquals(listOf(id, "3055", "المزة", 15000L, 30000L, 2.0, 4, 6), offer.run { listOf(order, number, area, base, fee, factor, near, active) })
    assertEquals(1_900_000L, offer.start)
    assertFalse(offer.trial)
  }
  @Test fun aRightClockKnowsHowLongTheMessageWasOnItsWay() {
    assertEquals("20 seconds on the way", 280_000L, read(wall = 1_020_000)!!.end - 50)
  }
  @Test fun aWrongClockIsNotBelieved() {
    assertEquals("behind", 300_000L, read(wall = 400_000)!!.end - 50)
    assertEquals("ahead by more than the offer lasts", 300_000L, read(wall = 9_000_000)!!.end - 50)
  }
  @Test fun aBrokenMessageRingsNothing() {
    assertNull(read(1_000_000, data = message - "until"))
    assertNull(read(1_000_000, data = message + ("order_id" to "1")))
    assertNull(read(1_000_000, data = message + ("until" to "soon")))
    assertNull(read(1_000_000, data = message + ("until" to "999999")))
    assertNotNull("what is only said about it may be missing", read(1_000_000, data = message - "near" - "active" - "factor"))
  }
  @Test fun moneyWithAFractionIsRead() {
    val offer = read(1_000_000, data = message + ("fee" to "22500.50") + ("factor" to "1.5"))!!
    assertEquals(22501L to 1.5, offer.fee to offer.factor)
  }
  @Test fun comesBackAsItWasSaved() {
    val offer = read(1_020_000)!!
    assertEquals(offer, RingOffer.restore(offer.save()))
    assertNull(RingOffer.restore("{}")); assertNull(RingOffer.restore("nonsense"))
  }

  /** The system may end the app while it rings, and starts its service again. */
  private fun again(desk: RingDesk) = RingDesk().apply { restore(desk.save()) }
  @Test fun theMinuteGoesOnAfterThePhoneEndedTheApp() {
    val desk = RingDesk(); val offer = read(1_000_000, elapsed = 0)!!
    desk.arrive(offer, 0); desk.ask(offer.key, Answer.DECLINE, 0); desk.tick(20_000)
    val back = again(desk); back.tick(20_300)
    assertEquals(Stage.RINGS to offer, back.front!!.run { stage to this.offer })
    back.tick(59_999); assertEquals(Stage.RINGS, back.front!!.stage)
    back.tick(60_000); assertEquals(Stage.WAITS to 60_000L, back.front!!.run { stage to rang })
  }
  @Test fun anAnswerThatWasOnItsWayIsCheckedAndNotSaidAgain() {
    val desk = RingDesk(); val offer = read(1_000_000, elapsed = 0)!!
    desk.arrive(offer, 0); desk.answer(offer.key, Answer.ACCEPT, 5000)
    again(desk).front!!.run { assertEquals(Stage.UNKNOWN to Answer.ACCEPT, stage to answer) }
  }
  @Test fun whatEndedStaysEnded() {
    val desk = RingDesk(); val offer = read(1_000_000, elapsed = 0)!!; val key = offer.key
    desk.arrive(offer, 0); desk.answer(key, Answer.DECLINE, 100); desk.reply(key, Answer.DECLINE, Reply.Stands("declined", next = "office"), 200)
    val back = again(desk)
    assertEquals(Stage.LEFT to "office", back.front!!.run { stage to next })
    back.tick(9000)
    assertFalse(again(back).arrive(offer, 9100))
  }
  @Test fun aBrokenRecordIsAnEmptyDesk() {
    for (text in listOf("", "{}", "[1]", """{"rings":[{"offer":"x"}],"ended":{}}""")) RingDesk().run { restore(text); assertTrue(rings.isEmpty()); assertNull(front) }
  }
}
