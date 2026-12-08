package net.naturecare.marketer.tracking

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.Drawable
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.util.Log
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * The marketer's order-tracking widget (redesign of 8 December 2026).
 *
 * - A frosted emblem carries the state: the riding courier while the order is out for delivery, the drawn check once it
 *   is delivered, the stage's own icon otherwise, and the NatureCare flower before there is an order.
 * - A connected stepper reads right to left: finished stages turn into checks, the current one is filled and ringed in
 *   the theme's accent (amber for a follow-up, coral for a cancellation or a return, mint once delivered), and a slow
 *   ping marks a stage that waits on someone. The compact size shows the same journey as a segmented line.
 * - The backdrop is the theme's hero gradient drawn at the cell's own size, with a soft light, the logo's flower as a
 *   watermark and a hairline edge, so the corners stay round and the card fills the cell at any size.
 * - Motion lives in animated vectors played by indeterminate ProgressBars (the one RemoteViews view that starts an
 *   Animatable by itself); with reduced motion, in the app or in the system, every one of them gives way to a still.
 */
class TrackingWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) { render(context, manager, ids) }
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) { render(context,manager,intArrayOf(id)) }

  internal enum class Tone { NEUTRAL, SUCCESS, WARNING, DANGER }
  internal enum class Node { DONE, CURRENT, UPCOMING }

  companion object {
    private val stops = intArrayOf(R.id.nc_stop0,R.id.nc_stop1,R.id.nc_stop2,R.id.nc_stop3,R.id.nc_stop4)
    private val nodes = intArrayOf(R.id.nc_node0,R.id.nc_node1,R.id.nc_node2,R.id.nc_node3,R.id.nc_node4)
    private val labels = intArrayOf(R.id.nc_stop_label0,R.id.nc_stop_label1,R.id.nc_stop_label2,R.id.nc_stop_label3,R.id.nc_stop_label4)
    private val tracksIn = intArrayOf(R.id.nc_track_in0,R.id.nc_track_in1,R.id.nc_track_in2,R.id.nc_track_in3,R.id.nc_track_in4)
    private val tracksOut = intArrayOf(R.id.nc_track_out0,R.id.nc_track_out1,R.id.nc_track_out2,R.id.nc_track_out3,R.id.nc_track_out4)
    private val pulses = intArrayOf(R.id.nc_pulse0,R.id.nc_pulse1,R.id.nc_pulse2,R.id.nc_pulse3,R.id.nc_pulse4)
    private val segments = intArrayOf(R.id.nc_seg0,R.id.nc_seg1,R.id.nc_seg2,R.id.nc_seg3,R.id.nc_seg4)
    private val bucketHeights = floatArrayOf(122f,198f,272f)

    // Status colours on the dark hero, from the app's night palette (success, warning, danger): every theme's widget is a
    // deep hero band with light text, so one set reads on all of them.
    internal const val SUCCESS = 0xFF78D6A3.toInt()
    internal const val WARNING = 0xFFF2B860.toInt()
    internal const val DANGER = 0xFFFF9580.toInt()

    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      render(context,manager,manager.getAppWidgetIds(ComponentName(context,TrackingWidget::class.java)))
    }

    internal fun tone(status: String?) = when(status) {
      "delivered" -> Tone.SUCCESS; "no_answer","closed","other" -> Tone.WARNING; "cancelled","returned" -> Tone.DANGER; else -> Tone.NEUTRAL
    }
    private fun toneColor(tone: Tone, palette: TrackingPalette) = when(tone) {
      Tone.NEUTRAL -> palette.ink; Tone.SUCCESS -> SUCCESS; Tone.WARNING -> WARNING; Tone.DANGER -> DANGER
    }
    private fun alpha(color: Int, a: Int) = Color.argb(a, Color.red(color), Color.green(color), Color.blue(color))
    private fun scale(context: Context) = context.resources.displayMetrics.density.coerceIn(1f,3f)

    /** A vector drawn into [bitmap]'s [box], tinted (or in its own colours when [tint] is null). */
    private fun drawVector(context: Context, resource: Int, tint: Int?, canvas: Canvas, box: RectF) {
      context.getDrawable(resource)?.mutate()?.apply {
        if(tint!=null) setTint(tint)
        setBounds(box.left.toInt(),box.top.toInt(),box.right.toInt(),box.bottom.toInt());draw(canvas)
      }
    }
    private fun icon(context: Context, resource: Int, tint: Int?, sizeDp: Float): Bitmap {
      val size=(sizeDp*scale(context)).toInt().coerceAtLeast(1)
      val bitmap=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888)
      drawVector(context,resource,tint,Canvas(bitmap),RectF(0f,0f,size.toFloat(),size.toFloat()))
      return bitmap
    }

    /** The emblem's frosted disc: the state's colour at low strength, a light falling from the top and a fine rim. */
    internal fun emblem(context: Context, palette: TrackingPalette, tone: Tone, sizeDp: Float): Bitmap {
      val d=scale(context);val size=(sizeDp*d).toInt().coerceAtLeast(2);val r=size/2f
      val bitmap=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);val canvas=Canvas(bitmap)
      val color=toneColor(tone,palette)
      canvas.drawCircle(r,r,r-d,Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color=alpha(color,if(tone==Tone.NEUTRAL) 0x26 else 0x38) })
      canvas.drawCircle(r,r,r-d,Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader=LinearGradient(0f,0f,0f,size.toFloat(),intArrayOf(alpha(palette.ink,0x2E),alpha(palette.ink,0x00)),floatArrayOf(0f,0.62f),Shader.TileMode.CLAMP)
      })
      canvas.drawCircle(r,r,r-d*0.9f,Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style=Paint.Style.STROKE;strokeWidth=d;this.color=alpha(color,if(tone==Tone.NEUTRAL) 0x4D else 0x8C)
      })
      return bitmap
    }

    /** A stepper node: a check once done, the stage's icon on a filled disc ringed in the accent while current, a quiet ring after. */
    internal fun node(context: Context, palette: TrackingPalette, kind: Node, status: String, sizeDp: Float): Bitmap {
      val d=scale(context);val size=(sizeDp*d).toInt().coerceAtLeast(2);val u=size/24f;val c=size/2f
      val bitmap=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);val canvas=Canvas(bitmap)
      val fill=Paint(Paint.ANTI_ALIAS_FLAG);val stroke=Paint(Paint.ANTI_ALIAS_FLAG).apply { style=Paint.Style.STROKE;strokeCap=Paint.Cap.ROUND;strokeJoin=Paint.Join.ROUND }
      fun check(color: Int, width: Float) {
        stroke.color=color;stroke.strokeWidth=width
        canvas.drawPath(Path().apply { moveTo(7.6f*u,12.3f*u);lineTo(10.5f*u,15.1f*u);lineTo(16.4f*u,9.2f*u) },stroke)
      }
      when(kind) {
        Node.DONE -> { fill.color=palette.ink;canvas.drawCircle(c,c,10.5f*u,fill);check(palette.from,2.1f*u) }
        Node.CURRENT -> {
          val tone=tone(status);val color=if(tone==Tone.NEUTRAL) palette.ink else toneColor(tone,palette)
          stroke.color=if(tone==Tone.NEUTRAL) palette.accent else alpha(color,0x99);stroke.strokeWidth=1.6f*u
          canvas.drawCircle(c,c,11.1f*u,stroke)
          fill.color=color;canvas.drawCircle(c,c,8.6f*u,fill)
          if(status=="delivered") check(palette.from,2f*u)
          else drawVector(context,TrackingRoute.icon(status),palette.from,canvas,RectF(c-5.4f*u,c-5.4f*u,c+5.4f*u,c+5.4f*u))
        }
        Node.UPCOMING -> {
          stroke.color=alpha(palette.ink,0x59);stroke.strokeWidth=1.4f*u;canvas.drawCircle(c,c,10.2f*u,stroke)
          drawVector(context,TrackingRoute.icon(status),alpha(palette.ink,0x80),canvas,RectF(c-5f*u,c-5f*u,c+5f*u,c+5f*u))
        }
      }
      return bitmap
    }

    // The backdrop is stretched with fitXY, so it is drawn at the cell's own proportions (a fixed 240px width made the
    // corners oval on wide cells). Capped at 2px per dp to keep the RemoteViews bitmap budget small.
    internal fun backdrop(palette: TrackingPalette, widthDp: Float, heightDp: Float, density: Float, flower: Drawable?=null): Bitmap {
      val scale=density.coerceIn(1f,2f)
      val width=(widthDp.coerceAtLeast(1f)*scale).toInt().coerceAtLeast(1);val height=(heightDp.coerceAtLeast(1f)*scale).toInt().coerceAtLeast(1)
      val w=width.toFloat();val h=height.toFloat()
      val bitmap=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);val canvas=Canvas(bitmap)
      val radius=minOf(24f*scale,w/2f,h/2f)
      val card=Path().apply { addRoundRect(RectF(0f,0f,w,h),radius,radius,Path.Direction.CW) }
      // The theme's hero gradient, from its deep end at the top right (where RTL reading starts) to the bottom left.
      canvas.drawPath(card,Paint(Paint.ANTI_ALIAS_FLAG).apply { shader=LinearGradient(w,0f,0f,h,palette.from,palette.to,Shader.TileMode.CLAMP) })
      canvas.save();canvas.clipPath(card)
      // A soft light above the top right corner, and a little depth toward the bottom.
      canvas.drawRect(0f,0f,w,h,Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader=RadialGradient(w*0.88f,-h*0.25f,maxOf(w,h)*0.85f,intArrayOf(alpha(palette.ink,0x1F),alpha(palette.ink,0x00)),null,Shader.TileMode.CLAMP)
      })
      canvas.drawRect(0f,h*0.45f,w,h,Paint().apply {
        shader=LinearGradient(0f,h*0.45f,0f,h,Color.TRANSPARENT,Color.argb(0x1F,0,0,0),Shader.TileMode.CLAMP)
      })
      // The logo's flower as a watermark, large and tilted, half off the bottom left corner.
      if(flower!=null) {
        val side=minOf(h*1.15f,w*0.62f)
        canvas.save()
        canvas.rotate(-14f,side*0.28f,h-side*0.28f)
        flower.mutate().apply {
          setTint(palette.ink);alpha=0x14
          setBounds((-side*0.22f).toInt(),(h-side*0.78f).toInt(),(side*0.78f).toInt(),(h+side*0.22f).toInt());draw(canvas)
        }
        canvas.restore()
      }
      canvas.restore()
      // A hairline edge, so the card stays crisp on a light wallpaper.
      val inset=scale*0.5f
      canvas.drawRoundRect(RectF(inset,inset,w-inset,h-inset),radius-inset,radius-inset,Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style=Paint.Style.STROKE;strokeWidth=scale;color=alpha(palette.ink,0x26)
      })
      return bitmap
    }

    private fun orders(count: Int) = when { count==2 -> "طلبان"; count in 3..10 -> "$count طلبات"; else -> "$count طلبًا" }
    private fun bold(text: String) = SpannableString(text).apply { setSpan(StyleSpan(android.graphics.Typeface.BOLD),0,length,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }

    // Exposed internally for real RemoteViews inflation tests, including oversized launcher hosts.
    internal fun card(context: Context, store: TrackingStore, row: TrackingOrder?, count: Int, size: Int, widthDp: Float=250f, heightDp: Float=bucketHeights[size]): RemoteViews {
      val motion=!store.reducedMotion() && Settings.Global.getFloat(context.contentResolver,Settings.Global.ANIMATOR_DURATION_SCALE,1f)>0
      val layout=when(size) { 0 -> R.layout.nc_tracking_compact; 2 -> R.layout.nc_tracking_tall; else -> R.layout.nc_tracking_widget }
      val view=RemoteViews(context.packageName,layout);val palette=store.palette()
      val status=row?.status;val tone=if(row==null) Tone.NEUTRAL else tone(status)
      view.setImageViewBitmap(R.id.nc_backdrop,backdrop(palette,widthDp,heightDp,context.resources.displayMetrics.density,context.getDrawable(R.drawable.nc_flower)))

      // The emblem.
      val emblemDp=when(size) { 0 -> 44f; 2 -> 52f; else -> 48f };val glyphDp=when(size) { 0 -> 24f; 2 -> 28f; else -> 26f }
      view.setImageViewBitmap(R.id.nc_emblem,emblem(context,palette,tone,emblemDp))
      val courier=motion && status=="in_delivery";val check=motion && status=="delivered"
      view.setViewVisibility(R.id.nc_courier,if(courier) View.VISIBLE else View.GONE)
      view.setViewVisibility(R.id.nc_check,if(check) View.VISIBLE else View.GONE)
      view.setViewVisibility(R.id.nc_icon,if(courier || check) View.GONE else View.VISIBLE)
      if(!courier && !check) view.setImageViewBitmap(R.id.nc_icon,when {
        row==null -> icon(context,R.drawable.nc_flower,null,glyphDp)
        status=="delivered" -> icon(context,R.drawable.nc_emblem_check,palette.ink,glyphDp)
        else -> icon(context,TrackingRoute.icon(status ?: "new"),palette.ink,glyphDp)
      })

      // The words.
      val time=row?.let { SimpleDateFormat("HH:mm",Locale.US).format(Date(it.updatedAt)) }
      // The large card has a footer line for the update time; the others carry it beside the order number.
      view.setTextViewText(R.id.nc_heading,when { row==null -> "NatureCare"; size<2 && time!=null -> "طلب رقم ${row.number} · $time"; else -> "طلب رقم ${row.number}" })
      view.setTextViewText(R.id.nc_state,row?.label ?: if(store.bound()) "تبدأ رحلتك عند قيد التوصيل" else "افتحي التطبيق لتسجيل الدخول")
      view.setTextColor(R.id.nc_heading,palette.muted);view.setTextColor(R.id.nc_state,palette.ink)
      view.setViewVisibility(R.id.nc_count,if(row!=null && count>1) View.VISIBLE else View.GONE)
      if(count>1) { view.setTextViewText(R.id.nc_count,orders(count));view.setTextColor(R.id.nc_count,palette.ink) }

      // The journey.
      val route=TrackingRoute.states(status ?: "new");val current=if(row==null) -1 else route.indexOf(status).coerceAtLeast(0)
      val reached=alpha(palette.ink,0xFF);val ahead=palette.ink
      // Under about 64 dp a column cannot hold a full stage name on one line («قيد التوصيل»): use the short names.
      val narrow=(widthDp-32f)/route.size<64f
      if(size==0) for(i in segments.indices) {
        view.setViewVisibility(segments[i],if(i<route.size) View.VISIBLE else View.GONE)
        if(i>=route.size) continue
        val color=when { i==current && tone!=Tone.NEUTRAL -> toneColor(tone,palette); i==current -> palette.accent; i<current -> reached; else -> ahead }
        view.setInt(segments[i],"setColorFilter",color)
        view.setInt(segments[i],"setImageAlpha",if(i<=current) 0xFF else 0x38)
      } else for(i in stops.indices) {
        view.setViewVisibility(stops[i],if(i<route.size) View.VISIBLE else View.GONE)
        if(i>=route.size) continue
        val kind=when { row==null || i>current -> Node.UPCOMING; i<current -> Node.DONE; else -> Node.CURRENT }
        view.setImageViewBitmap(nodes[i],node(context,palette,kind,route[i],if(size==2) 26f else 24f))
        val label=if(narrow) TrackingRoute.shortLabel(route[i]) else TrackingRoute.label(route[i])
        view.setTextViewText(labels[i],if(kind==Node.CURRENT) bold(label) else label)
        view.setTextColor(labels[i],when(kind) { Node.CURRENT -> palette.ink; Node.DONE -> alpha(palette.ink,0xD9); Node.UPCOMING -> alpha(palette.muted,0x99) })
        view.setViewVisibility(tracksIn[i],if(i==0) View.INVISIBLE else View.VISIBLE)
        view.setViewVisibility(tracksOut[i],if(i==route.lastIndex) View.INVISIBLE else View.VISIBLE)
        for((track,done) in listOf(tracksIn[i] to (i<=current),tracksOut[i] to (i+1<=current))) {
          view.setInt(track,"setColorFilter",palette.ink);view.setInt(track,"setImageAlpha",if(done) 0xE6 else 0x38)
        }
        val waiting=motion && kind==Node.CURRENT && row?.terminal==false && status!="in_delivery"
        view.setViewVisibility(pulses[i],if(waiting) View.VISIBLE else View.GONE)
      }

      // The detail: the recorded profit in the accent, a note, or what the state means.
      val profit=row?.takeIf { it.status=="delivered" && store.showProfit() && it.recorded && it.profit!=null }?.profit
      val extra: CharSequence=when {
        row==null -> "اختاري المظهر ومتابعة التوصيل من التفضيلات"
        profit!=null -> {
          val amount=TrackingPresentation.money(profit);val text="ربحك المُسجّل  $amount";val start=text.length-amount.length
          SpannableString(text).apply {
            setSpan(ForegroundColorSpan(palette.accent),start,text.length,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            setSpan(StyleSpan(android.graphics.Typeface.BOLD),start,text.length,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
          }
        }
        row.status=="other" && store.showNotes() && !row.note.isNullOrBlank() -> row.note
        row.status=="other" -> "افتحي الطلب لقراءة ملاحظة الكابتن"
        row.status=="no_answer" -> "بانتظار التواصل مع الزبون"
        row.status=="closed" -> "تعذّر التسليم · العنوان مغلق"
        row.status=="returned" -> "انتهت الرحلة بإعادة الطلب"
        row.status=="cancelled" -> "انتهت الرحلة بالإلغاء"
        row.status=="delivered" -> "اكتملت رحلة الطلب بنجاح"
        row.status=="new" -> "سُجّل الطلب وينتظر الكابتن"
        row.status=="assigned" -> "الكابتن يجهّز الطلب للانطلاق"
        else -> "الطلب مع الكابتن في رحلة التوصيل"
      }
      view.setTextViewText(R.id.nc_details,extra);view.setTextColor(R.id.nc_details,palette.muted)
      if(size==2) { view.setTextViewText(R.id.nc_time,if(time==null) "" else "آخر تحديث · $time");view.setTextColor(R.id.nc_time,alpha(palette.muted,0xCC)) }
      if(size>0) { view.setTextViewText(R.id.nc_open,if(time==null) "فتح التطبيق" else "التفاصيل");view.setTextColor(R.id.nc_open,palette.ink) }
      view.setOnClickPendingIntent(R.id.nc_widget,TrackingPresentation.launch(context,row?.id))
      view.setContentDescription(R.id.nc_widget,"${if(row==null) "متابعة طلباتك" else "طلب ${row.number}"} · ${row?.label.orEmpty()} · $extra · فتح التفاصيل")
      return view
    }
    // A cell under 176 dp gets the compact card, 260 dp and up the large one.
    internal fun sizeFor(height: Int)=if(height>=260) 2 else if(height>=176) 1 else 0
    private fun sized(context: Context, store: TrackingStore, row: TrackingOrder?, count: Int, width: Float, height: Float)=
      card(context,store,row,count,sizeFor(height.toInt()),width,height)
    // A launcher or drawable failure must not abort saving preferences, rebinding,
    // or logout. This fallback contains no order, account, note or financial data.
    internal fun publish(context: Context, id: Int, update: (RemoteViews) -> Unit, create: () -> RemoteViews) {
      try { update(create()) }
      catch (problem: RuntimeException) {
        Log.e("NatureCareTracking","Unable to render widget $id",problem)
        net.naturecare.diagnostics.NativeDiagnostics.capture(problem,"widget.render")
        val fallback=RemoteViews("android",android.R.layout.simple_list_item_1)
        val palette=TrackingStore(context).palette()
        fallback.setInt(android.R.id.text1,"setBackgroundColor",palette.from)
        fallback.setTextColor(android.R.id.text1,palette.ink)
        fallback.setTextViewText(android.R.id.text1,"افتحي NatureCare لتحديث متابعة الطلبات")
        fallback.setOnClickPendingIntent(android.R.id.text1,TrackingPresentation.launch(context,null))
        try { update(fallback) }
        catch (hostProblem: RuntimeException) { Log.e("NatureCareTracking","Launcher rejected widget $id",hostProblem); net.naturecare.diagnostics.NativeDiagnostics.capture(hostProblem,"widget.host") }
      }
    }
    @Suppress("DEPRECATION") // getParcelableArrayList(String): the typed overload needs API 33.
    private fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
      val store=TrackingStore(context);val rows=if(store.enabled() && store.bound()) store.rows() else emptyList();val row=rows.firstOrNull()
      for(id in ids) {
        publish(context,id,{ manager.updateAppWidget(id,it) }) {
          val options=manager.getAppWidgetOptions(id)
          val minWidth=options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,250).toFloat()
          val maxWidth=options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH,minWidth.toInt()).toFloat()
          // Android 12+: the launcher reports the exact cell sizes, so each layout (and its backdrop) matches its cell.
          val exact=if(Build.VERSION.SDK_INT>=31) options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
            ?.filter { it.width>0 && it.height>0 }?.distinct()?.take(16) else null
          if(Build.VERSION.SDK_INT>=31) RemoteViews(
            if(!exact.isNullOrEmpty()) exact.associateWith { sized(context,store,row,rows.size,it.width,it.height) }
            else bucketHeights.associate { SizeF(minWidth,it) to sized(context,store,row,rows.size,minWidth,it) })
          else {
            val portrait=sized(context,store,row,rows.size,minWidth,options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,198).toFloat())
            val landscape=sized(context,store,row,rows.size,maxWidth,options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,122).toFloat())
            RemoteViews(landscape,portrait)
          }
        }
      }
    }
  }
}
