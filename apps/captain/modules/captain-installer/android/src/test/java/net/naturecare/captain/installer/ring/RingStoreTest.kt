package net.naturecare.captain.installer.ring

import android.content.Context
import android.provider.Settings
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RingStoreTest {
  private val context: Context = RuntimeEnvironment.getApplication()
  private val offer = RingOffer("a", 300_000, 360_000, "3055", "المزة", 15000, 30000, 2.0, 4, 6, 0)
  private fun boot(n: Int) = Settings.Global.putInt(context.contentResolver, Settings.Global.BOOT_COUNT, n)

  @Test fun ringsAsTheOwnerAskedUntilHeChoosesOtherwise() {
    val store = RingStore(context)
    assertEquals(listOf(Tone.BLOOM, true, true, 0L), store.run { listOf(tone, overSilent, shake, triedAt) })
    store.tone = Tone.BEAT; store.overSilent = false; store.shake = false; store.triedAt = 5
    assertEquals(listOf(Tone.BEAT, false, false, 5L), RingStore(context).run { listOf(tone, overSilent, shake, triedAt) })
  }
  @Test fun anOfferIsKeptUntilThePhoneStartsAgain() {
    boot(7)
    val desk = RingDesk().apply { arrive(offer, 0) }
    RingStore(context).keep(desk)
    assertEquals(offer, RingDesk().also(RingStore(context)::recall).front?.offer)
    boot(8)
    assertTrue("its times count from the start of the phone", RingDesk().also(RingStore(context)::recall).rings.isEmpty())
  }
  @Test fun hisChoicesStayWhenHeSignsOutAndTheOffersDoNot() {
    val store = RingStore(context); store.tone = Tone.BELL
    store.keep(RingDesk().apply { arrive(offer, 0) }); store.keep(RingDesk())
    assertTrue(RingDesk().also(RingStore(context)::recall).rings.isEmpty())
    assertEquals(Tone.BELL, RingStore(context).tone)
  }
}
