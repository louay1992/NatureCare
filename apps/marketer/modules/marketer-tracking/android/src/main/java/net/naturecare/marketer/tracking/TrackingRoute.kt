package net.naturecare.marketer.tracking

object TrackingRoute {
  fun states(status: String): List<String> = when(status) {
    "cancelled" -> listOf("new","assigned","in_delivery","cancelled")
    "returned" -> listOf("new","assigned","in_delivery","delivered","returned")
    "no_answer","closed","other" -> listOf("new","assigned","in_delivery",status,"delivered")
    else -> listOf("new","assigned","in_delivery","delivered")
  }
  fun label(status: String) = when(status) {
    "new" -> "تم التسجيل"; "assigned" -> "مع الكابتن"; "in_delivery" -> "قيد التوصيل"
    "delivered" -> "تم التسليم"; "cancelled" -> "أُلغي الطلب"; "returned" -> "أُعيد الطلب"
    "no_answer" -> "لم يردّ"; "closed" -> "العنوان مغلق"; else -> "ملاحظة"
  }
  /** One-word stage names for a narrow widget, where five full labels would wrap. */
  fun shortLabel(status: String) = when(status) {
    "new" -> "سُجّل"; "assigned" -> "الكابتن"; "in_delivery" -> "التوصيل"
    "delivered" -> "سُلّم"; "cancelled" -> "أُلغي"; "returned" -> "أُعيد"
    "no_answer" -> "لم يردّ"; "closed" -> "مغلق"; else -> "ملاحظة"
  }
  fun icon(status: String) = when(status) {
    "new" -> R.drawable.nc_state_new; "assigned" -> R.drawable.nc_state_assigned
    "no_answer" -> R.drawable.nc_state_no_answer; "closed" -> R.drawable.nc_state_closed
    "other" -> R.drawable.nc_state_other; "delivered" -> R.drawable.nc_state_delivered
    "cancelled" -> R.drawable.nc_state_cancelled; "returned" -> R.drawable.nc_state_returned
    else -> R.drawable.nc_state_in_delivery
  }
}
