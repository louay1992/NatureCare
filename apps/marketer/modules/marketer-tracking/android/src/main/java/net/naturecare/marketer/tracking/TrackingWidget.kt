package net.naturecare.marketer.tracking

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews
import android.view.View
import java.text.DateFormat
import java.util.Date

class TrackingWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) { render(context, manager, ids) }
  companion object {
    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      render(context, manager, manager.getAppWidgetIds(ComponentName(context, TrackingWidget::class.java)))
    }
    private fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
      val store = TrackingStore(context); val rows = if (store.enabled() && store.bound()) store.rows() else emptyList()
      val row = rows.firstOrNull()
      for (id in ids) {
        val view = RemoteViews(context.packageName, R.layout.nc_tracking_widget)
        view.setTextViewText(R.id.nc_heading, if (row == null) "متابعة طلباتك" else "طلبك رقم ${row.number}")
        view.setTextViewText(R.id.nc_state, row?.label ?: if (store.bound()) "ستظهر طلباتك عند بدء التوصيل" else "افتحي التطبيق لتسجيل الدخول")
        view.setViewVisibility(R.id.nc_progress, if (row != null && !row.terminal) View.VISIBLE else View.GONE)
        view.setProgressBar(R.id.nc_progress, 3, row?.step ?: 0, false)
        view.setTextViewText(R.id.nc_details, if (row?.status == "delivered" && store.showProfit() && row.recorded && row.profit != null)
          "ربحك ${TrackingPresentation.money(row.profit)}" else if (row == null) "NatureCare" else
          "آخر تحديث ${DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(row.updatedAt))}${if (rows.size > 1) " · ${rows.size} طلبات" else ""}")
        view.setTextViewText(R.id.nc_open, "فتح التفاصيل")
        view.setOnClickPendingIntent(R.id.nc_widget, TrackingPresentation.launch(context, row?.id))
        manager.updateAppWidget(id, view)
      }
    }
  }
}
