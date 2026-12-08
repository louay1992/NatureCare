package net.naturecare.marketer.tracking

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.widget.FrameLayout
import android.widget.RemoteViews
import android.widget.TextView
import androidx.core.graphics.PathParser
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Legacy graphics shadows accepted a malformed path that crashes real VectorDrawable inflation. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk=[31])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class TrackingGraphicsTest {
  private val context: Context get() = RuntimeEnvironment.getApplication()
  private val statuses = listOf("new","assigned","in_delivery","no_answer","closed","other","delivered","cancelled","returned")

  @Test fun rendererRejectsTheExactPathReportedOnTheOwnersPhone() {
    assertThrows(RuntimeException::class.java) { PathParser.createPathFromPathData("M3.29L7L12L12L20.71L7") }
  }

  @Test fun everyShippedIconInflatesAndActuallyDrawsPixels() {
    val icons = statuses.map { TrackingRoute.icon(it) } + listOf(R.drawable.nc_tracking_leaf,R.drawable.nc_tracking_truck,R.drawable.nc_flower,
      R.drawable.nc_emblem_check,R.drawable.nc_chevron,R.drawable.nc_avd_courier,R.drawable.nc_avd_check)
    for (id in icons) {
      val bitmap=Bitmap.createBitmap(64,64,Bitmap.Config.ARGB_8888)
      requireNotNull(context.getDrawable(id)).apply { setBounds(0,0,64,64);draw(Canvas(bitmap)) }
      val pixels=IntArray(64*64);bitmap.getPixels(pixels,0,64,0,0,64,64)
      assertTrue("${context.resources.getResourceEntryName(id)} must draw visible pixels",pixels.any { it ushr 24 != 0 })
    }
  }

  @Test fun widgetPlaceholderAndEveryRouteSurviveClearDisableAndRebind() {
    val store=TrackingStore(context)
    store.clear()
    for (size in 0..2) TrackingWidget.card(context,store,null,0,size).apply(context,FrameLayout(context))
    store.bind("owner","binding")
    for (status in statuses) for(size in 0..2) {
      val row=TrackingOrder("00112233-4455-4677-8899-aabbccddeeff",14,status,3,System.currentTimeMillis(),true,null,false,null)
      TrackingWidget.card(context,store,row,1,size).apply(context,FrameLayout(context))
    }
    store.configure(false,false)
    store.clear()
    assertFalse(store.bound())
    for(size in 0..2) TrackingWidget.card(context,store,null,0,size).apply(context,FrameLayout(context))
    store.bind("next-owner","next-binding")
    assertEquals("next-binding",store.binding())
  }

  @Test fun drawingOrLauncherFailurePublishesANonSensitiveFallbackAndDoesNotAbortCleanup() {
    val store=TrackingStore(context);store.bind("owner","binding")
    var shown: RemoteViews?=null
    TrackingWidget.publish(context,7,{ shown=it }) { throw android.content.res.Resources.NotFoundException("broken drawable") }
    val fallback=requireNotNull(shown).apply(context,FrameLayout(context))
    assertEquals("افتحي NatureCare لتحديث متابعة الطلبات",fallback.findViewById<TextView>(android.R.id.text1).text.toString())
    var attempts=0
    TrackingWidget.publish(context,7,{ attempts++;throw IllegalArgumentException("launcher unavailable") }) {
      TrackingWidget.card(context,store,null,0,1)
    }
    assertEquals(2,attempts)
    store.clear()
    assertFalse(store.bound())
    assertTrue(store.rows().isEmpty())
  }
  /** The owner's phone showed oval corners: a 240px-wide backdrop was stretched to the full cell width. */
  @Test fun backdropKeepsTheCellsAspectSoItsCornersStayRound() {
    val palette=TrackingPalette.parse(null)
    for((width,height) in listOf(250f to 122f,370f to 198f,412f to 272f,230f to 300f)) {
      val bitmap=TrackingWidget.backdrop(palette,width,height,2.625f)
      assertEquals(width/height,bitmap.width.toFloat()/bitmap.height,0.02f)
      assertEquals("corner pixel must be transparent",0,bitmap.getPixel(0,0) ushr 24)
      val firstOnTop=(0 until bitmap.width).first { bitmap.getPixel(it,0) ushr 24 > 127 }
      val firstOnSide=(0 until bitmap.height).first { bitmap.getPixel(0,it) ushr 24 > 127 }
      assertEquals("corner must be a circle, not an ellipse",firstOnTop.toFloat(),firstOnSide.toFloat(),2f)
      assertTrue("bitmap must stay small enough for the launcher",bitmap.width<=width*2+1 && bitmap.height<=height*2+1)
    }
  }
}
