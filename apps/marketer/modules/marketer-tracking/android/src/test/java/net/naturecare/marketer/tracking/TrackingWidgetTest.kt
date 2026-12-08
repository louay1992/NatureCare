package net.naturecare.marketer.tracking

import android.content.Context
import android.graphics.Color
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.ProgressBar
import android.graphics.drawable.Animatable
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[24,31])
class TrackingWidgetTest {
  private lateinit var context: Context
  private lateinit var store: TrackingStore
  private val palette="""{"from":"#00495F","to":"#00698C","ink":"#FFFFFF","muted":"#D9EDF4"}"""
  private fun row(status: String)=TrackingOrder("00112233-4455-4677-8899-aabbccddeeff",14,status,3,System.currentTimeMillis(),true,null,false,"يرجى تحديد موعد جديد")
  @Before fun setup() { context=RuntimeEnvironment.getApplication();store=TrackingStore(context);store.clear();store.bind("a","b");store.configure(true,false,false,palette,true) }
  @Test fun selectedPaletteSurvivesStoreRecreationAndRejectsMalformedInput() {
    assertEquals(Color.parseColor("#00698C"),TrackingStore(context).palette().to)
    assertEquals(Color.WHITE,TrackingPalette.parse("bad").ink)
  }
  @Test fun adaptiveCardsFillTheLauncherCellAndInflateEveryState() {
    for(status in listOf("in_delivery","no_answer","closed","other","delivered","cancelled","returned")) for(size in 0..2) {
      val view=TrackingWidget.card(context,store,row(status),2,size,widthDp=360f).apply(context,FrameLayout(context))
      val card=view.findViewById<View>(R.id.nc_card)
      // The owner's phone showed a card fixed at 198dp floating in a taller cell: the card now fills whatever the launcher gives.
      assertEquals(ViewGroup.LayoutParams.MATCH_PARENT,card.layoutParams.height)
      assertTrue(view.findViewById<TextView>(R.id.nc_state).text.toString().isNotBlank())
      assertFalse(view.findViewById<TextView>(R.id.nc_details).text.contains("يرجى تحديد"))
      val route=TrackingRoute.states(status)
      if(size>0) assertEquals(TrackingRoute.label(status),view.findViewById<TextView>(intArrayOf(R.id.nc_stop_label0,R.id.nc_stop_label1,R.id.nc_stop_label2,R.id.nc_stop_label3,R.id.nc_stop_label4)[route.indexOf(status)]).text.toString())
    }
  }
  @Test fun notesRequireOptInAndMotionHasAStaticAlternative() {
    store.configure(true,false,true,palette,false)
    val note=TrackingWidget.card(context,store,row("other"),1,2).apply(context,FrameLayout(context))
    assertEquals("يرجى تحديد موعد جديد",note.findViewById<TextView>(R.id.nc_details).text.toString())
    for(size in 0..2) {
      val moving=TrackingWidget.card(context,store,row("in_delivery"),1,size).apply(context,FrameLayout(context))
      assertEquals(View.VISIBLE,moving.findViewById<View>(R.id.nc_courier).visibility)
      assertTrue(moving.findViewById<ProgressBar>(R.id.nc_courier).indeterminateDrawable is Animatable)
      assertEquals(View.GONE,moving.findViewById<View>(R.id.nc_icon).visibility)
      val done=TrackingWidget.card(context,store,row("delivered"),1,size).apply(context,FrameLayout(context))
      assertEquals(View.VISIBLE,done.findViewById<View>(R.id.nc_check).visibility)
    }
    // A stage that waits on someone pings; the courier already carries the motion of a delivery in progress.
    val waiting=TrackingWidget.card(context,store,row("assigned"),1,1).apply(context,FrameLayout(context))
    assertEquals(View.VISIBLE,waiting.findViewById<View>(R.id.nc_pulse1).visibility)
    assertEquals(View.GONE,waiting.findViewById<View>(R.id.nc_pulse0).visibility)
    store.configure(true,false,false,palette,true)
    for(status in listOf("in_delivery","delivered","assigned")) for(size in 0..2) {
      val fixed=TrackingWidget.card(context,store,row(status),1,size).apply(context,FrameLayout(context))
      assertEquals(View.VISIBLE,fixed.findViewById<View>(R.id.nc_icon).visibility)
      assertEquals(View.GONE,fixed.findViewById<View>(R.id.nc_courier).visibility)
      assertEquals(View.GONE,fixed.findViewById<View>(R.id.nc_check).visibility)
      if(size>0) for(id in intArrayOf(R.id.nc_pulse0,R.id.nc_pulse1,R.id.nc_pulse2,R.id.nc_pulse3,R.id.nc_pulse4)) assertEquals(View.GONE,fixed.findViewById<View>(id).visibility)
    }
  }
  @Test fun footerSeparatesTheUpdateTimeFromTheDetailsLinkWithoutPaddingSpaces() {
    val view=TrackingWidget.card(context,store,row("delivered"),1,2).apply(context,FrameLayout(context))
    val time=view.findViewById<TextView>(R.id.nc_time).text.toString()
    val open=view.findViewById<TextView>(R.id.nc_open).text.toString()
    assertTrue(time.startsWith("آخر تحديث · "))
    assertEquals("التفاصيل",open)
    assertFalse(open.contains("  ") || time.contains("  "))
    val placeholder=TrackingWidget.card(context,store,null,0,2).apply(context,FrameLayout(context))
    assertEquals("فتح التطبيق",placeholder.findViewById<TextView>(R.id.nc_open).text.toString())
    assertEquals("",placeholder.findViewById<TextView>(R.id.nc_time).text.toString())
    // The medium card carries the time beside the order number and keeps the details button.
    val medium=TrackingWidget.card(context,store,row("delivered"),1,1).apply(context,FrameLayout(context))
    assertTrue(Regex("^طلب رقم 14 · \\d{2}:\\d{2}$").matches(medium.findViewById<TextView>(R.id.nc_heading).text.toString()))
    assertEquals("التفاصيل",medium.findViewById<TextView>(R.id.nc_open).text.toString())
  }
  @Test fun theThemeAccentTravelsWithThePaletteAndOlderPalettesKeepADefault() {
    assertEquals(Color.parseColor("#E7E7E7"),TrackingPalette.parse("""{"from":"#00495F","to":"#00698C","ink":"#FFFFFF","muted":"#D9EDF4","accent":"#E7E7E7"}""").accent)
    assertEquals(TrackingPalette.DEFAULT_ACCENT,TrackingStore(context).palette().accent)
  }
  @Test fun countAndOrderNumberReadAsArabicWithoutAHashSign() {
    val view=TrackingWidget.card(context,store,row("in_delivery"),3,1).apply(context,FrameLayout(context))
    assertTrue(view.findViewById<TextView>(R.id.nc_heading).text.toString().startsWith("طلب رقم 14 · "))
    assertEquals("3 طلبات",view.findViewById<TextView>(R.id.nc_count).text.toString())
    val two=TrackingWidget.card(context,store,row("in_delivery"),2,1).apply(context,FrameLayout(context))
    assertEquals("طلبان",two.findViewById<TextView>(R.id.nc_count).text.toString())
    val one=TrackingWidget.card(context,store,row("in_delivery"),1,1).apply(context,FrameLayout(context))
    assertEquals(View.GONE,one.findViewById<View>(R.id.nc_count).visibility)
  }
  @Test fun narrowCellsUseOneWordStageNamesSoTheStepperNeverWraps() {
    val labels=intArrayOf(R.id.nc_stop_label0,R.id.nc_stop_label1,R.id.nc_stop_label2,R.id.nc_stop_label3,R.id.nc_stop_label4)
    val narrow=TrackingWidget.card(context,store,row("no_answer"),1,1,widthDp=250f).apply(context,FrameLayout(context))
    assertEquals("التوصيل",narrow.findViewById<TextView>(labels[2]).text.toString())
    assertEquals("لم يردّ",narrow.findViewById<TextView>(labels[3]).text.toString())
    val wide=TrackingWidget.card(context,store,row("no_answer"),1,1,widthDp=400f).apply(context,FrameLayout(context))
    assertEquals("قيد التوصيل",wide.findViewById<TextView>(labels[2]).text.toString())
    for(id in labels) assertEquals(1,narrow.findViewById<TextView>(id).maxLines)
  }
}
