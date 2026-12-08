package net.naturecare.marketer.tracking

import android.content.Context
import android.graphics.Color
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.ViewFlipper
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
      val view=TrackingWidget.card(context,store,row(status),2,size).apply(context,FrameLayout(context))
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
    val moving=TrackingWidget.card(context,store,row("in_delivery"),1,1).apply(context,FrameLayout(context))
    assertTrue(moving.findViewById<View>(R.id.nc_bike0).parent is ViewFlipper)
    store.configure(true,false,false,palette,true)
    val fixed=TrackingWidget.card(context,store,row("in_delivery"),1,1).apply(context,FrameLayout(context))
    assertNotNull(fixed.findViewById<View>(R.id.nc_icon))
    assertNull(fixed.findViewById<View>(R.id.nc_bike0))
  }
  @Test fun footerSeparatesTheUpdateTimeFromTheDetailsLinkWithoutPaddingSpaces() {
    val view=TrackingWidget.card(context,store,row("delivered"),1,1).apply(context,FrameLayout(context))
    val time=view.findViewById<TextView>(R.id.nc_time).text.toString()
    val open=view.findViewById<TextView>(R.id.nc_open).text.toString()
    assertTrue(time.startsWith("آخر تحديث · "))
    assertEquals("التفاصيل ←",open)
    assertFalse(open.contains("  ") || time.contains("  "))
    val placeholder=TrackingWidget.card(context,store,null,0,1).apply(context,FrameLayout(context))
    assertEquals("فتح التطبيق ←",placeholder.findViewById<TextView>(R.id.nc_open).text.toString())
    assertEquals("",placeholder.findViewById<TextView>(R.id.nc_time).text.toString())
  }
}
