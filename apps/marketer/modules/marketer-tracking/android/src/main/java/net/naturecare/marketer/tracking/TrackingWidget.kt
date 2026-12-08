package net.naturecare.marketer.tracking

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.SizeF
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class TrackingWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) { render(context, manager, ids) }
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) { render(context,manager,intArrayOf(id)) }
  companion object {
    private val stops = intArrayOf(R.id.nc_stop0,R.id.nc_stop1,R.id.nc_stop2,R.id.nc_stop3,R.id.nc_stop4)
    private val icons = intArrayOf(R.id.nc_stop_icon0,R.id.nc_stop_icon1,R.id.nc_stop_icon2,R.id.nc_stop_icon3,R.id.nc_stop_icon4)
    private val labels = intArrayOf(R.id.nc_stop_label0,R.id.nc_stop_label1,R.id.nc_stop_label2,R.id.nc_stop_label3,R.id.nc_stop_label4)
    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      render(context,manager,manager.getAppWidgetIds(ComponentName(context,TrackingWidget::class.java)))
    }
    private fun icon(context: Context, resource: Int, tint: Int): Bitmap {
      val bitmap=Bitmap.createBitmap(48,48,Bitmap.Config.ARGB_8888)
      context.getDrawable(resource)?.mutate()?.apply { setTint(tint);setBounds(0,0,48,48);draw(Canvas(bitmap)) }
      return bitmap
    }
    private val bucketHeights=floatArrayOf(122f,198f,272f)
    // The backdrop is stretched with fitXY, so it is drawn at the cell's own proportions (a fixed 240px width made the
    // corners oval on wide cells). Capped at 2px per dp to keep the RemoteViews bitmap budget small.
    internal fun backdrop(palette: TrackingPalette, widthDp: Float, heightDp: Float, density: Float): Bitmap {
      val scale=density.coerceIn(1f,2f)
      val width=(widthDp.coerceAtLeast(1f)*scale).toInt().coerceAtLeast(1);val height=(heightDp.coerceAtLeast(1f)*scale).toInt().coerceAtLeast(1)
      val bitmap=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888)
      val paint=Paint(Paint.ANTI_ALIAS_FLAG).apply { shader=LinearGradient(width.toFloat(),0f,0f,height.toFloat(),palette.from,palette.to,Shader.TileMode.CLAMP) }
      val radius=minOf(24f*scale,width/2f,height/2f)
      Canvas(bitmap).drawRoundRect(0f,0f,width.toFloat(),height.toFloat(),radius,radius,paint)
      return bitmap
    }
    // Exposed internally for real RemoteViews inflation tests, including existing oversized launcher hosts.
    internal fun card(context: Context, store: TrackingStore, row: TrackingOrder?, count: Int, size: Int, widthDp: Float=250f, heightDp: Float=bucketHeights[size]): RemoteViews {
      val moving=row?.status=="in_delivery" && !store.reducedMotion() && Settings.Global.getFloat(context.contentResolver,Settings.Global.ANIMATOR_DURATION_SCALE,1f)>0
      val layout=when(size) {
        0 -> if(moving) R.layout.nc_tracking_compact_moving else R.layout.nc_tracking_compact
        2 -> if(moving) R.layout.nc_tracking_tall_moving else R.layout.nc_tracking_tall
        else -> if(moving) R.layout.nc_tracking_medium_moving else R.layout.nc_tracking_widget
      }
      val view=RemoteViews(context.packageName,layout);val palette=store.palette()
      view.setImageViewBitmap(R.id.nc_backdrop,backdrop(palette,widthDp,heightDp,context.resources.displayMetrics.density))
      if(moving) for((i,id) in listOf(R.id.nc_bike0,R.id.nc_bike1,R.id.nc_bike2).withIndex())
        view.setImageViewBitmap(id,icon(context,listOf(R.drawable.nc_bike_0,R.drawable.nc_bike_1,R.drawable.nc_bike_2)[i],palette.ink))
      else view.setImageViewBitmap(R.id.nc_icon,icon(context,TrackingRoute.icon(row?.status ?: "new"),palette.ink))
      view.setTextViewText(R.id.nc_heading,if(row==null) "NatureCare · متابعة طلباتك" else "NatureCare · طلب #${row.number}${if(count>1) " · $count طلبات" else ""}")
      view.setTextViewText(R.id.nc_state,row?.label ?: if(store.bound()) "تبدأ رحلتك عند قيد التوصيل" else "افتحي التطبيق لتسجيل الدخول")
      view.setTextColor(R.id.nc_heading,palette.muted);view.setTextColor(R.id.nc_state,palette.ink)
      view.setTextColor(R.id.nc_details,palette.muted);view.setTextColor(R.id.nc_time,palette.muted);view.setTextColor(R.id.nc_open,palette.ink)
      val route=TrackingRoute.states(row?.status ?: "new");val current=route.indexOf(row?.status ?: "new").coerceAtLeast(0)
      view.setViewVisibility(R.id.nc_progress,if(row==null) View.GONE else View.VISIBLE)
      view.setProgressBar(R.id.nc_progress,route.lastIndex,current,false)
      if(size>0) for(i in stops.indices) {
        view.setViewVisibility(stops[i],if(i<route.size && row!=null) View.VISIBLE else View.GONE)
        if(i<route.size) {
          view.setTextViewText(labels[i],TrackingRoute.label(route[i]))
          view.setTextColor(labels[i],if(i==current) palette.ink else palette.muted)
          view.setImageViewBitmap(icons[i],icon(context,TrackingRoute.icon(route[i]),if(i<=current) palette.ink else palette.muted))
        }
      }
      val time=row?.let { SimpleDateFormat("HH:mm",Locale.US).format(Date(it.updatedAt)) }
      val extra=when {
        row==null -> "اختاري المظهر ومتابعة التوصيل من التفضيلات"
        row.status=="other" && store.showNotes() && !row.note.isNullOrBlank() -> row.note
        row.status=="other" -> "افتحي الطلب لقراءة ملاحظة الكابتن"
        row.status=="delivered" && store.showProfit() && row.recorded && row.profit!=null -> "ربحك المُسجّل ${TrackingPresentation.money(row.profit)}"
        row.status=="no_answer" -> "بانتظار التواصل مع الزبون"
        row.status=="closed" -> "تعذّر التسليم · العنوان مغلق"
        row.status=="returned" -> "انتهت الرحلة بإعادة الطلب"
        row.status=="cancelled" -> "انتهت الرحلة بالإلغاء"
        row.status=="delivered" -> "اكتملت رحلة الطلب بنجاح"
        else -> "الطلب مع الكابتن في رحلة التوصيل"
      }
      view.setTextViewText(R.id.nc_details,extra)
      view.setTextViewText(R.id.nc_time,if(time==null) "" else "آخر تحديث · $time")
      view.setTextViewText(R.id.nc_open,if(time==null) "فتح التطبيق ←" else "التفاصيل ←")
      view.setOnClickPendingIntent(R.id.nc_widget,TrackingPresentation.launch(context,row?.id))
      view.setContentDescription(R.id.nc_widget,"${if(row==null) "متابعة طلباتك" else "طلب ${row.number}"} · ${row?.label.orEmpty()} · $extra · فتح التفاصيل")
      return view
    }
    internal fun sizeFor(height: Int)=if(height>=272) 2 else if(height>=198) 1 else 0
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
