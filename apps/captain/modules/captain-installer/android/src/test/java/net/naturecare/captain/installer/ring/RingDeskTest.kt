package net.naturecare.captain.installer.ring

import org.junit.Assert.*
import org.junit.Test

/** The owner's rule, with the clock in hand: a full minute without a break, and only the captain's answer ends it sooner. */
class RingDeskTest {
  private val desk = RingDesk()
  private val minute = RingDesk.MINUTE
  private fun offer(order: String = "a", left: Long = 5 * minute, trial: Boolean = false) =
    RingOffer(order, until = left, start = left + minute, number = "3055", area = "المزة", base = 15000, fee = 30000, factor = 2.0,
      near = 4, active = 6, shift = 0, trial = trial)
  private fun stage(order: String = "a") = desk.rings.find { it.offer.order == order }?.stage
  private fun key(order: String = "a") = desk.rings.first { it.offer.order == order }.key
  private val front get() = desk.front?.offer?.order
  private fun open(state: String, next: String? = null) = Reply.Stands(state, number = "3055", start = 7 * minute, next = next)

  @Test fun ringsAFullMinuteAndThenWaitsQuietlyUntilTheEndOfItsTime() {
    assertTrue(desk.arrive(offer(), 0))
    for (now in 0 until minute step 500) { desk.tick(now); assertEquals("at $now", Stage.RINGS, stage()) }
    assertEquals(minute, desk.nextChange(1000))
    desk.tick(minute)
    assertEquals(Stage.WAITS, stage())
    assertEquals(5 * minute, desk.nextChange(minute))
    desk.tick(5 * minute - 1); assertEquals(Stage.WAITS, stage())
    desk.tick(5 * minute); assertEquals(Stage.OVER, stage())
  }
  @Test fun aLateMessageRingsOnlyForTheTimeThatIsLeft() {
    desk.arrive(offer(left = 9000), 0)
    assertEquals(9000L, desk.nextChange(0))
    desk.tick(8999); assertEquals(Stage.RINGS, stage())
    desk.tick(9000); assertEquals(Stage.OVER, stage())
  }
  @Test fun aMessageThatComesAfterItsEndDoesNotRing() {
    assertFalse(desk.arrive(offer(left = 100), 100))
    assertTrue(desk.rings.isEmpty())
  }
  @Test fun theQuestionDoesNotSilenceItAndTheAnswerDoesAtOnce() {
    desk.arrive(offer(), 0)
    desk.ask(key(), Answer.DECLINE, 1000); desk.tick(2000)
    assertEquals(Stage.RINGS to Answer.DECLINE, stage() to desk.front!!.ask)
    desk.ask(key(), null, 2000)
    assertEquals(Stage.RINGS to null, stage() to desk.front!!.ask)
    assertTrue(desk.answer(key(), Answer.DECLINE, 3000))
    assertEquals(Stage.SENDS, stage())
    desk.reply(key(), Answer.DECLINE, open("declined", next = "office"), 3500)
    assertEquals(Stage.LEFT to "office", stage() to desk.front!!.next)
  }
  @Test fun theQuestionIsPutDownWhenItsMinutePasses() {
    desk.arrive(offer(), 0); desk.ask(key(), Answer.ACCEPT, 1000); desk.tick(minute)
    assertEquals("the question he is reading stays", Stage.WAITS to Answer.ACCEPT, stage() to desk.front!!.ask)
  }
  @Test fun aTouchThatWasMeantForWhatStoodThereIsNoAnswer() {
    desk.arrive(offer("a"), 1000)
    assertFalse(desk.answer(key("a"), Answer.ACCEPT, 1000 + RingDesk.SETTLES - 1)); assertEquals(Stage.RINGS, stage("a"))
    desk.arrive(offer("b"), 2000)
    assertTrue(desk.answer(key("a"), Answer.ACCEPT, 5000)); desk.reply(key("a"), Answer.ACCEPT, open("accepted"), 5500)
    val turn = 5500 + RingDesk.RESULT
    desk.tick(turn); assertEquals("b", front)
    assertFalse("his finger was on its way to the first one", desk.answer(key("b"), Answer.ACCEPT, turn + 300)); assertEquals(Stage.RINGS, stage("b"))
    assertTrue(desk.answer(key("b"), Answer.ACCEPT, turn + RingDesk.SETTLES))
  }
  /** Found by an independent reader (30 December 2026): a quiet offer came back under the finger that went for «افتح الطلب» of another one, and was accepted. */
  @Test fun anOfferThatComesBackUnderHisFingerTakesNoTouch() {
    desk.arrive(offer("a"), 0); desk.tick(minute)
    desk.arrive(offer("b", left = 9 * minute), 2 * minute)
    desk.answer(key("b"), Answer.ACCEPT, 2 * minute + 1000); desk.reply(key("b"), Answer.ACCEPT, open("accepted"), 2 * minute + 1001)
    val turn = 2 * minute + 1001 + RingDesk.RESULT
    desk.tick(turn); assertEquals("a", front)
    assertFalse(desk.answer(key("a"), Answer.ACCEPT, turn + RingDesk.SETTLES - 1)); assertEquals(Stage.WAITS, stage("a"))
    assertTrue(desk.answer(key("a"), Answer.ACCEPT, turn + RingDesk.SETTLES))
  }
  /** «أقبل الطلب» comes back where «نعم، أعتذر» stood, and an impatient second touch would have said the opposite. */
  @Test fun theButtonsThatComeBackAfterATroubleTakeNoTouchAtFirst() {
    desk.arrive(offer(), 0); desk.ask(key(), Answer.DECLINE, 1000); desk.answer(key(), Answer.DECLINE, 2000)
    desk.reply(key(), Answer.DECLINE, Reply.NotRecorded, 2500); assertEquals(Stage.FAILED, stage())
    assertFalse(desk.answer(key(), Answer.ACCEPT, 2500 + RingDesk.SETTLES - 1)); assertEquals(Stage.FAILED, stage())
    assertTrue(desk.answer(key(), Answer.DECLINE, 2500 + RingDesk.SETTLES))
  }
  @Test fun aQuestionThatHasJustComeIsNotAnswered() {
    desk.arrive(offer(), 0); desk.ask(key(), Answer.DECLINE, 5000)
    assertFalse("he had touched the wrong button, and goes for the other", desk.answer(key(), Answer.DECLINE, 5300))
    assertEquals(Stage.RINGS to Answer.DECLINE, stage() to desk.front!!.ask)
    desk.ask(key(), Answer.DECLINE, 5400); assertTrue("asked twice, it is the same question", desk.answer(key(), Answer.DECLINE, 5000 + RingDesk.SETTLES))
  }
  @Test fun heSeesThatItIsAskedAboutAndWhenNobodyAnswered() {
    desk.arrive(offer(), 0); desk.answer(key(), Answer.ACCEPT, 1000)
    desk.check(key(), 1500); assertFalse("his answer is still on its way", desk.front!!.checks)
    desk.reply(key(), Answer.ACCEPT, Reply.Silent, 9000)
    desk.check(key(), 9200); assertTrue(desk.front!!.checks)
    desk.reply(key(), null, Reply.Silent, 9500); assertEquals(listOf(false, true), desk.front!!.run { listOf(checks, missed) })
    desk.check(key(), 9700); assertEquals(listOf(true, false), desk.front!!.run { listOf(checks, missed) })
    desk.reply(key(), null, open("open"), 9900); assertEquals(Stage.FAILED to false, stage() to desk.front!!.checks)
  }
  @Test fun twoTapsAreOneAnswer() {
    desk.arrive(offer(), 0)
    assertTrue(desk.answer(key(), Answer.ACCEPT, 1000))
    assertFalse(desk.answer(key(), Answer.DECLINE, 1010))
    assertFalse(desk.answer(key(), Answer.ACCEPT, 1020))
    desk.reply(key(), Answer.ACCEPT, open("accepted"), 1500)
    assertEquals(Stage.TAKEN, stage())
    assertEquals(7 * minute, desk.front!!.offer.start)
    assertFalse(desk.answer(key(), Answer.DECLINE, 1600))
  }
  @Test fun whatWasNotRecordedCanBeSaidAgainUntilTheEnd() {
    desk.arrive(offer(), 0)
    desk.answer(key(), Answer.ACCEPT, 1000); desk.reply(key(), Answer.ACCEPT, Reply.NotRecorded, 1500)
    assertEquals(Stage.FAILED, stage())
    desk.answer(key(), Answer.ACCEPT, 2200); desk.reply(key(), Answer.ACCEPT, Reply.NotSent, 2300)
    assertEquals(Stage.OFFLINE to Answer.ACCEPT, stage() to desk.front!!.answer)
    desk.tick(minute); assertEquals(Stage.OFFLINE, stage())
    assertTrue(desk.answer(key(), Answer.ACCEPT, 2 * minute)); desk.reply(key(), Answer.ACCEPT, open("accepted"), 2 * minute + 1)
    assertEquals(Stage.TAKEN, stage())
  }
  @Test fun anAnswerWithoutAReplyIsNeitherHisNorLost() {
    desk.arrive(offer(), 0)
    desk.answer(key(), Answer.ACCEPT, 1000); desk.reply(key(), Answer.ACCEPT, Reply.Silent, 9000)
    assertEquals(Stage.UNKNOWN, stage())
    assertFalse("it is not said twice", desk.answer(key(), Answer.ACCEPT, 9100))
    desk.reply(key(), null, Reply.Silent, 9500); assertEquals(Stage.UNKNOWN, stage())
    desk.reply(key(), null, open("open"), 9900)
    assertEquals("it stands as before, so nothing was recorded", Stage.FAILED, stage())
    desk.answer(key(), Answer.ACCEPT, 10_500); desk.reply(key(), Answer.ACCEPT, Reply.Silent, 10_600)
    desk.tick(6 * minute); assertEquals("the clock does not decide it", Stage.UNKNOWN, stage())
    desk.reply(key(), null, open("accepted"), 6 * minute); assertEquals(Stage.TAKEN, stage())
  }
  @Test fun anAnswerOnItsWayWhenTheTimeEndsIsDecidedByTheServer() {
    desk.arrive(offer(left = 5000), 0)
    desk.answer(key(), Answer.ACCEPT, 4990); desk.tick(5000); desk.tick(5400)
    assertEquals(Stage.SENDS, stage())
    desk.reply(key(), Answer.ACCEPT, open("over"), 5500); assertEquals(Stage.OVER, stage())
  }
  @Test fun aLateTapChangesNothing() {
    desk.arrive(offer(left = 5000), 0)
    assertFalse(desk.answer(key(), Answer.ACCEPT, 5000))
    assertEquals(Stage.OVER, stage())
  }
  @Test fun itStopsWhenTheOfferEndsElsewhere() {
    for ((why, stage) in listOf("withdrawn" to Stage.GONE, "held" to Stage.HELD, "accepted" to Stage.TAKEN, "declined" to Stage.LEFT)) {
      val desk = RingDesk(); desk.arrive(offer(), 0)
      desk.end("a", 5 * minute, why, 2000)
      assertEquals(stage, desk.front!!.stage)
    }
  }
  @Test fun theEndOfAnotherOfferOfTheSameOrderDoesNotStopIt() {
    desk.arrive(offer(), 0); desk.end("a", 4 * minute, "withdrawn", 1000)
    assertEquals(Stage.RINGS, stage())
  }
  @Test fun theEndThatOvertakesItsOfferKeepsThePhoneQuiet() {
    desk.end("a", 5 * minute, "withdrawn", 0)
    assertFalse(desk.arrive(offer(), 100))
    assertTrue("the same order offered to him again rings", desk.arrive(offer(left = 6 * minute), 200))
  }
  @Test fun theEndDoesNotSpeakBeforeTheReplyToHisAnswer() {
    desk.arrive(offer(), 0); desk.answer(key(), Answer.ACCEPT, 1000)
    desk.end("a", 5 * minute, "withdrawn", 1100); assertEquals(Stage.SENDS, stage())
    desk.reply(key(), Answer.ACCEPT, Reply.Silent, 1200); assertEquals("then what was heard decides", Stage.GONE, stage())
  }
  @Test fun theSameMessageTwiceIsOneRing() {
    assertTrue(desk.arrive(offer(), 0)); assertFalse(desk.arrive(offer(), 5000))
    assertEquals(1, desk.rings.size)
    desk.tick(minute); assertEquals("and its minute is not begun again", Stage.WAITS, stage())
    desk.answer(key(), Answer.DECLINE, minute + 1); desk.reply(key(), Answer.DECLINE, open("declined"), minute + 2)
    desk.dismiss(key())
    assertFalse("nor after its answer", desk.arrive(offer(), minute + 3))
  }
  @Test fun aSecondOfferWaitsForItsTurnAndHasItsOwnMinute() {
    desk.arrive(offer("a"), 0); desk.arrive(offer("b", left = 4 * minute), 20_000)
    assertEquals("nothing changes under his finger", "a", front)
    desk.answer(key("a"), Answer.DECLINE, 50_000); desk.reply(key("a"), Answer.DECLINE, open("declined"), 50_500)
    assertEquals("he sees how the first one ended", "a", front)
    assertEquals(50_500 + RingDesk.RESULT, desk.nextChange(50_500))
    desk.tick(50_500 + RingDesk.RESULT); assertEquals("b", front)
    desk.tick(50_499 + RingDesk.RESULT + minute); assertEquals(Stage.RINGS, stage("b"))
    desk.tick(50_500 + RingDesk.RESULT + minute); assertEquals(Stage.WAITS, stage("b"))
  }
  @Test fun aQuietOfferLeavesThePlaceToOneThatRings() {
    desk.arrive(offer("a"), 0); desk.tick(minute); assertEquals(Stage.WAITS, stage("a"))
    desk.arrive(offer("b", left = 9 * minute), 2 * minute)
    assertEquals("b", front)
    desk.answer(key("b"), Answer.ACCEPT, 2 * minute + 1000); desk.reply(key("b"), Answer.ACCEPT, open("accepted"), 2 * minute + 1001)
    desk.tick(2 * minute + 1001 + RingDesk.RESULT); assertEquals("and gets it back", "a", front)
  }
  @Test fun theNextOfferWaitsWhileHeAnswersTheFirst() {
    desk.arrive(offer("a"), 0); desk.arrive(offer("b", left = 9 * minute), 1000)
    desk.ask(key("a"), Answer.DECLINE, minute - 2000); desk.tick(minute)
    assertEquals("its minute is over, and nothing changes under his finger", Stage.WAITS to "a", stage("a") to front)
    assertEquals(minute - 2000 + RingDesk.BUSY, desk.nextChange(minute))
    assertTrue(desk.answer(key("a"), Answer.DECLINE, minute + 3000)); desk.reply(key("a"), Answer.DECLINE, open("declined"), minute + 3500)
    desk.tick(minute + 3500 + RingDesk.RESULT); assertEquals(Stage.RINGS to "b", stage("b") to front)
  }
  /** Found by an independent reader (30 December 2026): the next one took the place of a failed answer after a second and a half, just as he tried again. */
  @Test fun anAnswerThatDidNotArriveKeepsItsPlaceForHisSecondTry() {
    for ((trouble, stage) in listOf(Reply.NotRecorded to Stage.FAILED, Reply.NotSent to Stage.OFFLINE, Reply.Silent to Stage.UNKNOWN)) {
      val desk = RingDesk(); desk.arrive(offer("a"), 0); desk.arrive(offer("b", left = 9 * minute), 1000)
      val (a, b) = desk.rings; val fails = 17_000L; val turn = fails + RingDesk.BUSY
      desk.answer(a.key, Answer.ACCEPT, 5000); desk.reply(a.key, Answer.ACCEPT, trouble, fails)
      assertEquals(turn, desk.nextChange(fails))
      desk.tick(turn - 1); assertEquals(stage to a, a.stage to desk.front)
      desk.tick(turn); assertEquals(Stage.RINGS to b, b.stage to desk.front)
    }
  }
  @Test fun askingHowItEndedIsATouchLikeAnyOther() {
    desk.arrive(offer("a"), 0); desk.arrive(offer("b", left = 9 * minute), 1000)
    desk.answer(key("a"), Answer.ACCEPT, 5000); desk.reply(key("a"), Answer.ACCEPT, Reply.Silent, 17_000)
    desk.check(key("a"), 28_000); val turn = 28_000 + RingDesk.BUSY
    desk.tick(turn - 1); assertEquals("he waits for the word he asked for", "a", front)
    desk.tick(turn); assertEquals(Stage.RINGS to "b", stage("b") to front)
  }
  @Test fun aHandThatHasLeftTheFirstMakesRoomForTheNext() {
    desk.arrive(offer("a"), 0); desk.tick(minute); desk.touch(key("a"), minute + 1000)
    desk.arrive(offer("b", left = 9 * minute), minute + 2000); assertEquals("a", front)
    val turn = minute + 1000 + RingDesk.BUSY
    desk.tick(turn - 1); assertEquals("a", front)
    desk.tick(turn); assertEquals(Stage.RINGS to "b", stage("b") to front)
    desk.tick(turn + minute - 1); assertEquals("and it has a full minute of its own", Stage.RINGS, stage("b"))
  }
  @Test fun theTrialEndsWithItsMinuteAndAsksNobody() {
    desk.arrive(offer(trial = true), 0)
    desk.tick(minute); assertEquals(Stage.OVER, stage())
  }
  @Test fun anOfferTakesThePlaceOfTheTrial() {
    desk.arrive(offer("t", trial = true), 0); assertTrue(desk.arrive(offer(), 5000))
    assertEquals(Stage.RINGS to "a", stage() to front); assertNull(stage("t"))
    assertFalse("and none begins over an offer", desk.arrive(offer("t2", trial = true), 6000))
  }
  @Test fun aResultThatNeverComesDoesNotStayForever() {
    desk.arrive(offer(), 0); desk.answer(key(), Answer.ACCEPT, 1000); desk.reply(key(), Answer.ACCEPT, Reply.Silent, 13_000)
    assertEquals(5 * minute + RingDesk.LOST, desk.nextChange(14_000))
    desk.tick(5 * minute + RingDesk.LOST - 1); assertEquals(Stage.UNKNOWN, stage())
    desk.tick(5 * minute + RingDesk.LOST); assertTrue(desk.rings.isEmpty())
  }
  @Test fun aPhoneThatMayNoLongerAnswerIsToldOnlyWhenItAnswers() {
    desk.arrive(offer(), 0)
    desk.reply(key(), null, Reply.Refused, 500)
    assertTrue("signed out in between: it is not his to hear", desk.rings.isEmpty())
    desk.arrive(offer("b"), 1000); desk.answer(key("b"), Answer.ACCEPT, 2000); desk.reply(key("b"), Answer.ACCEPT, Reply.Refused, 2500)
    assertEquals(Stage.REFUSED, stage("b"))
  }
  @Test fun whatEndedLeavesAfterItWasSeen() {
    desk.arrive(offer(), 0); desk.answer(key(), Answer.DECLINE, 1000); desk.reply(key(), Answer.DECLINE, open("declined"), 2000)
    assertEquals(2000 + Stage.LEFT.lingers, desk.nextChange(2000))
    desk.tick(2000 + Stage.LEFT.lingers)
    assertTrue(desk.rings.isEmpty()); assertNull(desk.front); assertNull(desk.nextChange(9000))
  }
  @Test fun aReplyAboutWhatIsNoLongerThereIsForgotten() {
    desk.arrive(offer(), 0); val gone = key(); desk.clear()
    desk.reply(gone, Answer.ACCEPT, open("accepted"), 100)
    assertTrue(desk.rings.isEmpty())
  }
  @Test fun theServersClockCorrectsThePhones() {
    desk.arrive(offer(left = 2 * minute), 0)
    // The phone took its own clock for right, three minutes ahead of the server's: five minutes are left, not two.
    desk.reply(key(), null, Reply.Stands("open", now = 0, asked = 1000, heard = 1400), 1400)
    assertEquals(1200 + 2 * minute, desk.front!!.end)
    desk.tick(minute); assertEquals("its minute stays a minute", Stage.WAITS, stage())
  }
}
