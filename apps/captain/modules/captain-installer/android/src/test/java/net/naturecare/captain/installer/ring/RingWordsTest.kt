package net.naturecare.captain.installer.ring

import org.junit.Assert.*
import org.junit.Test

class RingWordsTest {
  private val minute = RingDesk.MINUTE
  /** 28 December 2026, 14:25 in Damascus. */
  private val start = 1798457100000L
  private fun offer(near: Int = 4, active: Int = 6, factor: Double = 2.0, area: String = "المزة", trial: Boolean = false) =
    RingOffer("a", 5 * minute, start, "3055", area, base = 15000, fee = 30000, factor = factor, near = near, active = active, shift = 0, trial = trial)
  private fun ring(offer: RingOffer = offer(), then: RingDesk.(String) -> Unit = {}): Ring {
    val desk = RingDesk(); desk.arrive(offer, 0); desk.then(offer.key); return desk.front!!
  }
  private fun says(state: String, answer: Answer = Answer.ACCEPT, next: String? = null, offer: RingOffer = offer()) = RingWords.page(ring(offer) {
    answer(it, answer, 1000); reply(it, answer, Reply.Stands(state, next = next), 2000) }, hide = true)
  private fun card(hide: Boolean, ring: Ring = ring()) = RingWords.card(ring, hide).run { "$title / $text" }

  @Test fun theOfferIsNamedByItsAreaAndNeverByTheCustomer() {
    val open = RingWords.page(ring(), hide = true)
    assertEquals("طلب سريع في المزة", open.title)
    assertEquals("معك 4 طلبات في المنطقة نفسها", open.text)
    assertEquals("بضعف أجرتك المعتادة", open.money)
    assertNull(open.note)
    assertEquals("طلب سريع", RingWords.page(ring(offer(area = "")), true).title)
  }
  @Test fun theAmountsAreShownOnlyWhenHeChoseSo() {
    val open = RingWords.page(ring(), hide = false)
    assertEquals("30,000" to "أجرتك، بدل 15,000 في التوصيل العادي", open.money to open.note)
    assertEquals("طلب سريع في المزة / أجرتك 30,000 ل.س، بدل 15,000", card(false))
    assertEquals("طلب سريع في المزة / بضعف أجرتك المعتادة", card(true))
    val hidden = RingWords.page(ring(), true).run { "$title$text$money$note" } + card(true)
    assertFalse(hidden.contains("30,000") || hidden.contains("15,000"))
  }
  @Test fun theRaiseIsSaidAsItIs() {
    assertEquals("أجرتك المعتادة × 1.5", RingWords.page(ring(offer(factor = 1.5)), true).money)
    assertEquals("أجرتك المعتادة × 3", RingWords.page(ring(offer(factor = 3.0)), true).money)
    assertNull("nothing is claimed that the server did not say", RingWords.page(ring(offer(factor = 0.0)), true).money)
  }
  @Test fun hisOwnOrdersAreCountedInCorrectArabic() {
    fun near(n: Int, all: Int = n) = RingWords.page(ring(offer(near = n, active = all)), true).text
    assertEquals("معك طلب آخر في المنطقة نفسها", near(1))
    assertEquals("معك طلبان في المنطقة نفسها", near(2))
    assertEquals("معك 3 طلبات في المنطقة نفسها", near(3))
    assertEquals("معك 10 طلبات في المنطقة نفسها", near(10))
    assertEquals("معك 11 طلباً في المنطقة نفسها", near(11))
    assertEquals("معك 103 طلبات في المنطقة نفسها", near(103))
    assertEquals("خارج مناطق طلباتك الآن", near(0, 3))
    assertEquals("with no orders there is nothing to compare", "", near(0, 0))
  }
  @Test fun everyEndSaysWhatHappenedAndNothingMore() {
    says("accepted").run { assertEquals(listOf("صار الطلب معك", "", "انطلق به قبل 2:25 مساءً"), listOf(title, text, money)) }
    assertEquals("اعتذرت عنه" to "انتقل الآن إلى كابتن آخر، وجولتك كما هي.", says("declined", Answer.DECLINE, "captain").run { title to text })
    assertEquals("عاد الآن إلى الإدارة، وجولتك كما هي.", says("declined", Answer.DECLINE, "office").text)
    assertEquals("جولتك كما هي.", says("declined", Answer.DECLINE).text)
    assertEquals("انتهى وقت القبول" to "لم يعد الطلب بانتظارك، وجولتك كما هي.", says("over").run { title to text })
    assertEquals("سُحب هذا الطلب" to "لم يعد متاحاً، ولا شيء عليك.", says("gone").run { title to text })
    assertEquals("توقف هذا الطلب" to "اعترض الزبون عليه، ولا شيء عليك الآن.", says("held").run { title to text })
  }
  @Test fun whatDidNotArriveIsNotCalledDone() {
    fun after(reply: Reply, answer: Answer) = RingWords.page(ring { answer(it, answer, 1000); reply(it, answer, reply, 2000) }, true).title
    assertEquals("لم يصل قبولك", after(Reply.NotRecorded, Answer.ACCEPT))
    assertEquals("لم يصل اعتذارك", after(Reply.NotRecorded, Answer.DECLINE))
    assertEquals("لا يوجد اتصال", after(Reply.NotSent, Answer.ACCEPT))
    assertEquals("النتيجة غير مؤكدة", after(Reply.Silent, Answer.ACCEPT))
    assertEquals("هذا الهاتف لا يستطيع الإجابة", after(Reply.Refused, Answer.ACCEPT))
  }
  @Test fun theQuestionReplacesTheWordsOfTheCard() {
    assertEquals("تعتذر عن هذا الطلب؟ / ينتقل فوراً إلى غيرك، ولا يمكنك التراجع.", card(true, ring { ask(it, Answer.DECLINE, 0) }))
    assertEquals("تقبل هذا الطلب؟ / تنطلق به قبل 2:25 مساءً.", card(true, ring { ask(it, Answer.ACCEPT, 0) }))
    assertEquals("طلب سريع في المزة / يصل قبولك…", card(true, ring { answer(it, Answer.ACCEPT, 1000) }))
    assertEquals("the app says it in the place of the buttons, and the card keeps his fee", "أجرتك 30,000 ل.س، بدل 15,000",
      RingWords.card(ring { answer(it, Answer.ACCEPT, 1000) }, false, inside = true).text)
    assertEquals("طلب سريع في المزة / يصل اعتذارك…", card(true, ring { answer(it, Answer.DECLINE, 1000) }))
  }
  @Test fun whatIsLeftOnThePhoneNeverSaysThatItRangWhenItDidNot() {
    fun missed(offer: RingOffer = offer(), then: RingDesk.(String) -> Unit) = RingWords.notice(ring(offer, then))?.run { "$title / $text" }
    assertEquals("فاتك طلب سريع في المزة / رنّ هاتفك دقيقة كاملة، ثم انتهى وقت قبوله", missed { tick(minute); tick(5 * minute) })
    assertEquals("فاتك طلب سريع في المزة / رنّ هاتفك 9 ثوانٍ، ثم انتهى وقت قبوله", missed(offer().copy(until = 9000)) { tick(9000) })
    assertEquals("فاتك طلب سريع في المزة / رنّ هاتفك 25 ثانية، ثم انتهى وقت قبوله", missed(offer().copy(until = 25000)) { tick(25000) })
    assertEquals("فاتك طلب سريع في المزة / انتهى وقت قبوله قبل أن يرن", missed { reply(it, null, Reply.Stands("over"), 400) })
    assertEquals("نتيجة الطلب السريع في المزة غير مؤكدة / افتح التطبيق لترى إن صار معك",
      missed { answer(it, Answer.ACCEPT, 1000); reply(it, Answer.ACCEPT, Reply.Silent, 13_000) })
    assertEquals("فاتك طلب سريع في المزة / لم يصل قبولك قبل انتهاء وقته",
      missed { answer(it, Answer.ACCEPT, 1000); reply(it, Answer.ACCEPT, Reply.NotRecorded, 2000); tick(5 * minute) })
    assertNull("he had declined it", missed { answer(it, Answer.DECLINE, 1000); reply(it, Answer.DECLINE, Reply.NotSent, 2000); tick(5 * minute) })
    assertEquals("الطلب 3055 معك / انطلق به قبل 2:25 مساءً", missed { answer(it, Answer.ACCEPT, 1000); reply(it, Answer.ACCEPT, Reply.Stands("accepted"), 2000) })
    assertEquals("سُحب الطلب السريع في المزة / لم يعد متاحاً، ولا شيء عليك", missed { end("a", 5 * minute, "withdrawn", 100) })
    assertNull(missed { answer(it, Answer.DECLINE, 1000); reply(it, Answer.DECLINE, Reply.Stands("declined"), 2000) })
    assertNull("a trial leaves nothing behind", missed(offer(trial = true)) { tick(minute) })
  }
  @Test fun theTrialSpeaksOfItselfAlone() {
    val trial = offer(trial = true)
    assertEquals("تجربة الرنين" to "هكذا يصلك الطلب السريع والهاتف مقفل.", RingWords.page(ring(trial), true).run { title to text })
    assertEquals("هكذا يرن هاتفك. أقفله لترى الصفحة كاملة.", RingWords.card(ring(trial), true, inside = true).text)
    assertEquals("وصلك الرنين" to "هكذا تقبل الطلب السريع.", says("accepted", offer = trial).run { title to text })
    assertEquals("هكذا تعتذر عن الطلب السريع.", says("declined", Answer.DECLINE, offer = trial).text)
    assertEquals("رنّ هاتفك دقيقة كاملة" to "ولم تجب. أعد التجربة وهاتفك قريب منك.", RingWords.page(ring(trial) { tick(minute) }, true).run { title to text })
  }
  @Test fun theClockIsThatOfDamascusWhateverThePhoneSays() {
    val was = java.util.TimeZone.getDefault()
    try {
      java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("America/New_York"))
      assertEquals("2:25" to "مساءً", RingWords.clock(start) to RingWords.part(start))
      assertEquals("12:05" to "صباحاً", (start - 14 * 3600000 - 20 * minute).let { RingWords.clock(it) to RingWords.part(it) })
    } finally { java.util.TimeZone.setDefault(was) }
  }
  @Test fun anUnknownResultSaysThatItIsAskedAboutAndWhenNobodyAnswered() {
    val lost: RingDesk.(String) -> Unit = { answer(it, Answer.ACCEPT, 1000); reply(it, Answer.ACCEPT, Reply.Silent, 13_000); check(it, 14_000) }
    assertEquals("النتيجة غير مؤكدة / نتحقق الآن…", card(true, ring(then = lost)))
    assertEquals("النتيجة غير مؤكدة" to "لم يصل ردّ بعد. حاول مرة أخرى.", RingWords.page(ring { lost(it); reply(it, null, Reply.Silent, 14_000) }, true).run { title to text })
  }
  @Test fun theTimeLeftIsReadAloudInWords() {
    assertEquals(listOf("4 دقائق و12 ثانية", "دقيقتان", "دقيقة وثانية واحدة", "9 ثوانٍ", "11 دقيقة", "أقل من ثانية"),
      listOf(252_000L, 120_000L, 61_000L, 9_000L, 660_000L, 0L).map(RingWords::spoken))
  }
  @Test fun theTimeLeftIsCountedInMinutesAndSeconds() {
    assertEquals(listOf("5:00", "3:59", "0:09", "0:00", "0:00"), listOf(300_000L, 239_000L, 8_001L, 0L, -5L).map(RingWords::left))
  }
}
