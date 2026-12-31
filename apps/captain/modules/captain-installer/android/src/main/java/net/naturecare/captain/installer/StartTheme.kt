package net.naturecare.captain.installer

import android.app.UiModeManager
import android.content.Context
import android.os.Build

/** Android draws the first window of a start before the app runs. From Android 12 it remembers, for this app alone, whether that window stands in
 * the dark, so a captain on the night theme is not met by white paper in the dark. The pages themselves follow the app's own theme as before. */
object StartTheme {
  fun keep(context: Context, dark: Boolean) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    context.getSystemService(UiModeManager::class.java)?.setApplicationNightMode(if (dark) UiModeManager.MODE_NIGHT_YES else UiModeManager.MODE_NIGHT_NO)
  }
}
