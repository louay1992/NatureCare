package net.naturecare.captain.installer.ring

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** What the ringing page says: [money] is a number when there is a [note] under it, and words when there is none. */
data class Page(val title: String, val text: String = "", val money: String? = null, val note: String? = null)
data class Card(val title: String, val text: String)

/** Every word of the ring outside the app. None of them names the customer, and the amounts are said only to a captain who shows them. */
object RingWords {
  /** Left out where large letters need its room. */
  const val USUAL = " في التوصيل العادي"
  private val damascus = TimeZone.getTimeZone("Asia/Damascus")
  private fun format(pattern: String, time: Long) = SimpleDateFormat(pattern, Locale.US).apply { timeZone = damascus }.format(Date(time))
  fun clock(time: Long): String = format("h:mm", time)
  fun part(time: Long): String = if (format("H", time).toInt() < 12) "صباحاً" else "مساءً"
  fun at(time: Long) = "${clock(time)} ${part(time)}"
  /** The time that is left, as minutes and seconds. A second that has begun is counted. */
  fun left(ms: Long): String = ((ms.coerceAtLeast(0) + 999) / 1000).let { "%d:%02d".format(Locale.US, it / 60, it % 60) }
  /** The same for a screen reader, which reads «4:12» as a time of day. */
  fun spoken(ms: Long): String {
    val all = ((ms.coerceAtLeast(0) + 999) / 1000).toInt(); val m = all / 60; val s = all % 60
    val minutes = when { m == 0 -> null; m == 1 -> "دقيقة"; m == 2 -> "دقيقتان"; few(m) -> "$m دقائق"; else -> "$m دقيقة" }
    val rest = when { s == 0 -> null; s == 2 -> "ثانيتان"; else -> seconds(s) }
    return listOfNotNull(minutes, rest).joinToString(" و").ifEmpty { "أقل من ثانية" }
  }
  fun amount(value: Long): String = "%,d".format(Locale.US, value)

  private fun few(n: Int) = n % 100 in 3..10
  private fun orders(n: Int) = when {
    n == 2 -> "طلبان"
    few(n) -> "$n طلبات"
    n % 100 > 10 -> "$n طلباً"
    else -> "$n طلب"
  }
  private fun seconds(n: Int) = when {
    n == 1 -> "ثانية واحدة"
    n == 2 -> "ثانيتين"
    few(n) -> "$n ثوانٍ"
    else -> "$n ثانية"
  }

  private fun named(offer: RingOffer) = if (offer.area.isEmpty()) "طلب سريع" else "طلب سريع في ${offer.area}"
  private fun theNamed(offer: RingOffer) = if (offer.area.isEmpty()) "الطلب السريع" else "الطلب السريع في ${offer.area}"
  private fun nearby(offer: RingOffer) = when {
    offer.near > 1 -> "معك ${orders(offer.near)} في المنطقة نفسها"
    offer.near == 1 -> "معك طلب آخر في المنطقة نفسها"
    offer.active > 0 -> "خارج مناطق طلباتك الآن"
    else -> ""
  }
  private fun raise(factor: Double): String? = when {
    factor == 2.0 -> "بضعف أجرتك المعتادة"
    factor > 1 -> "أجرتك المعتادة × ${"%.2f".format(Locale.US, factor).trimEnd('0').trimEnd('.')}"
    else -> null
  }
  private fun open(offer: RingOffer, hide: Boolean): Page {
    val title = if (offer.trial) "تجربة الرنين" else named(offer)
    val text = if (offer.trial) "هكذا يصلك الطلب السريع والهاتف مقفل." else nearby(offer)
    return if (hide || offer.fee <= 0) Page(title, text, raise(offer.factor))
      else Page(title, text, amount(offer.fee), "أجرتك، بدل ${amount(offer.base)}$USUAL")
  }

  fun page(ring: Ring, hide: Boolean): Page = with(ring) {
    if (offer.trial) when (stage) {
      Stage.TAKEN -> return Page("وصلك الرنين", "هكذا تقبل الطلب السريع.")
      Stage.LEFT -> return Page("وصلك الرنين", "هكذا تعتذر عن الطلب السريع.")
      Stage.OVER -> return Page("رنّ هاتفك دقيقة كاملة", "ولم تجب. أعد التجربة وهاتفك قريب منك.")
      else -> Unit
    }
    when (stage) {
      Stage.NEXT, Stage.RINGS, Stage.WAITS, Stage.SENDS -> open(offer, hide)
      Stage.TAKEN -> Page("صار الطلب معك", money = "انطلق به قبل ${at(offer.start)}")
      Stage.LEFT -> Page("اعتذرت عنه", when (next) {
        "captain" -> "انتقل الآن إلى كابتن آخر، وجولتك كما هي."
        "office" -> "عاد الآن إلى الإدارة، وجولتك كما هي."
        else -> "جولتك كما هي."
      })
      Stage.OVER -> Page("انتهى وقت القبول", "لم يعد الطلب بانتظارك، وجولتك كما هي.")
      Stage.GONE -> Page("سُحب هذا الطلب", "لم يعد متاحاً، ولا شيء عليك.")
      Stage.HELD -> Page("توقف هذا الطلب", "اعترض الزبون عليه، ولا شيء عليك الآن.")
      Stage.FAILED -> Page(if (answer == Answer.DECLINE) "لم يصل اعتذارك" else "لم يصل قبولك", "لم يُسجَّل شيء. أعد المحاولة قبل انتهاء الوقت.")
      Stage.OFFLINE -> Page("لا يوجد اتصال", "لم يُرسل جوابك. أعد المحاولة حين تعود الشبكة.")
      Stage.UNKNOWN -> Page("النتيجة غير مؤكدة", if (missed) "لم يصل ردّ بعد. حاول مرة أخرى." else "انقطع الردّ بعد الإرسال. قد يكون جوابك وصل، فلا تكرره.")
      Stage.REFUSED -> Page("هذا الهاتف لا يستطيع الإجابة", "افتح التطبيق وسجّل دخولك، ثم أجب منه.")
    }
  }

  fun question(ring: Ring): Card? = when (ring.ask) {
    Answer.ACCEPT -> Card("تقبل هذا الطلب؟", "تنطلق به قبل ${at(ring.offer.start)}.")
    // To another captain or back to the office: which of the two is known only after he has declined.
    Answer.DECLINE -> Card("تعتذر عن هذا الطلب؟", "ينتقل فوراً إلى غيرك، ولا يمكنك التراجع.")
    null -> null
  }
  fun sending(ring: Ring) = if (ring.checks) "نتحقق الآن" else if (ring.answer == Answer.DECLINE) "يصل اعتذارك" else "يصل قبولك"

  /** The same in two lines, for the phone's own card and for the one [inside] the app, which says in the place of its buttons what is on its way. */
  fun card(ring: Ring, hide: Boolean, inside: Boolean = false): Card {
    question(ring)?.let { return it }
    val page = page(ring, hide)
    val offer = ring.offer
    return Card(page.title, when (ring.stage) {
      Stage.NEXT, Stage.RINGS, Stage.WAITS, Stage.SENDS -> if (ring.stage == Stage.SENDS && !inside) "${sending(ring)}…"
        else if (offer.trial && inside) "هكذا يرن هاتفك. أقفله لترى الصفحة كاملة."
        else if (page.note != null) "أجرتك ${page.money} ل.س، بدل ${amount(offer.base)}" else page.money ?: page.text
      Stage.TAKEN -> page.money ?: page.text
      Stage.UNKNOWN -> if (ring.checks && !inside) "${sending(ring)}…" else page.text
      else -> page.text
    })
  }

  /** What stays on the phone after it ended, or null when nothing has to. */
  fun notice(ring: Ring): Card? = with(ring) {
    if (offer.trial) return null
    when (stage) {
      Stage.TAKEN -> Card(if (offer.number.isEmpty()) "صار الطلب السريع معك" else "الطلب ${offer.number} معك", "انطلق به قبل ${at(offer.start)}")
      Stage.OVER -> if (answer == Answer.DECLINE) null else Card("فاتك ${named(offer)}", when {
        answer == Answer.ACCEPT -> "لم يصل قبولك قبل انتهاء وقته"
        rang >= RingDesk.MINUTE - 1000 -> "رنّ هاتفك دقيقة كاملة، ثم انتهى وقت قبوله"
        rang >= 1000 -> "رنّ هاتفك ${seconds((rang / 1000).toInt())}، ثم انتهى وقت قبوله"
        else -> "انتهى وقت قبوله قبل أن يرن"
      })
      Stage.GONE -> Card("سُحب ${theNamed(offer)}", "لم يعد متاحاً، ولا شيء عليك")
      Stage.HELD -> Card("توقف ${theNamed(offer)}", "اعترض الزبون عليه، ولا شيء عليك الآن")
      Stage.UNKNOWN -> Card("نتيجة ${theNamed(offer)} غير مؤكدة", "افتح التطبيق لترى إن صار معك")
      else -> null
    }
  }
}
