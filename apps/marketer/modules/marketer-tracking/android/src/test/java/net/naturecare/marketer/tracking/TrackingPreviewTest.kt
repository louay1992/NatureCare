package net.naturecare.marketer.tracking

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.view.View
import android.widget.FrameLayout
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * Renders the widget in every state, size and a second theme with real native graphics, laid out at a launcher cell's
 * size over a wallpaper, into build/widget-previews (uploaded by the check), so a design change is reviewed on pixels.
 * The animated parts show their resting frame.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk=[31], qualifiers="xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class TrackingPreviewTest {
  private val context: Context get() = RuntimeEnvironment.getApplication()
  private val out = File(System.getProperty("user.dir"),"build/widget-previews").apply { mkdirs() }
  private fun row(status: String) = TrackingOrder("00112233-4455-4677-8899-aabbccddeeff",26,status,3,System.currentTimeMillis()-4*60000,true,
    if(status=="delivered") 162645.0 else null,status=="delivered",if(status=="other") "الزبون طلب التسليم بعد الساعة الخامسة مساءً عند باب البناء الخلفي" else null)

  private fun shot(name: String, store: TrackingStore, row: TrackingOrder?, count: Int, widthDp: Float, heightDp: Float) {
    val density=context.resources.displayMetrics.density;val pad=(16*density).toInt()
    val w=(widthDp*density).toInt();val h=(heightDp*density).toInt()
    val host=FrameLayout(context)
    host.addView(TrackingWidget.card(context,store,row,count,TrackingWidget.sizeFor(heightDp.toInt()),widthDp,heightDp).apply(context,host))
    host.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY))
    host.layout(0,0,w,h)
    val bitmap=Bitmap.createBitmap(w+pad*2,h+pad*2,Bitmap.Config.ARGB_8888);val canvas=Canvas(bitmap)
    canvas.drawPaint(Paint().apply { shader=LinearGradient(0f,0f,0f,bitmap.height.toFloat(),0xFF3D5BA8.toInt(),0xFF8E5C7E.toInt(),Shader.TileMode.CLAMP) })
    canvas.translate(pad.toFloat(),pad.toFloat());host.draw(canvas)
    File(out,"$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG,100,it) }
  }

  @Test fun rendersEveryStateAndSize() {
    // The app declares supportsRtl (its manifest is merged on the phone, not in this module's test), without which the
    // widget's layoutDirection="rtl" is ignored.
    context.applicationInfo.flags=context.applicationInfo.flags or android.content.pm.ApplicationInfo.FLAG_SUPPORTS_RTL
    val store=TrackingStore(context);store.clear();store.bind("a","b")
    store.configure(true,true,true,null,false)
    val sizes=listOf("compact" to 122f,"medium" to 176f,"large" to 260f)
    for(status in listOf("new","assigned","in_delivery","no_answer","closed","other","delivered","cancelled","returned"))
      for((label,height) in sizes) shot("${status}-$label",store,row(status),if(status=="in_delivery") 3 else 1,360f,height)
    for((label,height) in sizes) shot("placeholder-$label",store,null,0,360f,height)
    shot("in_delivery-roomy",store,row("in_delivery"),3,380f,215f)
    shot("other-roomy",store,row("other"),1,380f,300f)
    shot("in_delivery-narrow",store,row("in_delivery"),1,250f,190f)
    shot("no_answer-narrow",store,row("no_answer"),1,250f,190f)
    store.configure(true,true,true,"""{"from":"#00495F","to":"#00698C","ink":"#FFFFFF","muted":"#D9EDF4","accent":"#E7E7E7"}""",false)
    shot("delivered-cerulean",store,row("delivered"),1,360f,190f)
    store.configure(true,true,true,"""{"from":"#432D84","to":"#6346BD","ink":"#FFFAF0","muted":"#EAE3FD","accent":"#FFEAA3"}""",false)
    shot("assigned-violet",store,row("assigned"),1,360f,190f)
    assertTrue(out.listFiles()!!.size>=30)
  }

  /** The emblem artwork, large, on the nature hero: the courier, the check and every stage icon at rest. */
  @Test fun rendersTheEmblemArtworkLarge() {
    val art=listOf(R.drawable.nc_avd_courier,R.drawable.nc_avd_check,R.drawable.nc_flower)+
      listOf("new","assigned","in_delivery","no_answer","closed","other","delivered","cancelled","returned").map { TrackingRoute.icon(it) }
    val cell=240;val bitmap=Bitmap.createBitmap(cell*art.size,cell,Bitmap.Config.ARGB_8888);val canvas=Canvas(bitmap)
    canvas.drawColor(0xFF0F4A2B.toInt())
    for((i,id) in art.withIndex()) context.getDrawable(id)!!.mutate().apply { setBounds(i*cell+20,20,i*cell+cell-20,cell-20);draw(canvas) }
    File(out,"artwork.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG,100,it) }
  }
}
