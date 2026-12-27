package net.naturecare.plusplate

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.os.SystemClock
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

class PlusPlateModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NatureCarePlusPlate")
    View(PlusPlateView::class) {
      Prop("scene") { view, values: FloatArray -> view.updateScene(values) }
    }
  }
}

// The stars plate from plates.js. Paint the six original transparent layers
// directly into one view. Movement never changes layout or the semantics tree.
class PlusPlateView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val ink = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val bounds = RectF()
  private fun layer(id: Int): Bitmap = requireNotNull(BitmapFactory.decodeResource(resources, id))
  private val star = layer(R.drawable.nc_plus_star)
  private val orbit = layer(R.drawable.nc_plus_orbit)
  private val glow = layer(R.drawable.nc_plus_glow)
  private val ray = layer(R.drawable.nc_plus_ray)
  private val flash = layer(R.drawable.nc_plus_flash)
  private val trail = layer(R.drawable.nc_plus_trail)
  private var running = false
  private var previous = 0L
  private var time = 4.0
  private var ripple = 99.0
  private var tap = 0
  private var replay = 0
  private var x = 90.0
  private var y = 90.0

  init {
    setWillNotDraw(false)
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
  }

  fun updateScene(values: FloatArray) {
    if (values.size != 6) return
    val reduced = values[1] != 0f
    running = values[0] != 0f && !reduced
    when {
      reduced -> { time = 4.0; ripple = 99.0 }
      values[2].toInt() != tap -> {
        ripple = 0.0
        x = values[3].toDouble()
        y = values[4].toDouble()
      }
      values[5].toInt() != replay -> { time = 0.0; ripple = 99.0 }
    }
    tap = values[2].toInt()
    replay = values[5].toInt()
    previous = 0
    invalidate()
  }

  private fun seed(i: Int): Double {
    val n = sin(i * 612.56 + 39.85) * 1342.97
    return n - kotlin.math.floor(n)
  }

  private fun ease(value: Double): Double {
    val u = 1 - value.coerceIn(0.0, 1.0)
    return 1 - u * u * u
  }

  private fun paintAt(canvas: Canvas, bitmap: Bitmap, cx: Double, cy: Double, half: Double, alpha: Double = 1.0) {
    if (half < .18 || alpha <= .001) return
    ink.alpha = (alpha * 255).roundToInt().coerceIn(0, 255)
    bounds.set((cx - half).toFloat(), (cy - half).toFloat(), (cx + half).toFloat(), (cy + half).toFloat())
    canvas.drawBitmap(bitmap, null, bounds, ink)
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (width <= 0 || height <= 0) return
    if (running) {
      val now = SystemClock.uptimeMillis()
      val dt = if (previous == 0L) 0.0 else (now - previous).coerceIn(0L, 100L) / 1000.0
      previous = now
      time += dt
      ripple = min(99.0, ripple + dt)
    }
    val t = time
    val b = sin(PI * min(1.0, ripple / 2.35))
    canvas.save()
    canvas.scale(width / 360f, height / 180f)
    for (i in 0 until 7) {
      val fx = seed(i + 4) * 384 - 8
      paintAt(canvas, flash, fx, seed(i + 195) * 176, (1.9 + 1.6 * sin(i + 2.6 * t)) * 1.8, if (fx > 181) .19 else .65)
    }
    canvas.restore()

    val side = min(width * .48f, 215f * resources.displayMetrics.density)
    canvas.save()
    canvas.translate(0f, (height - side) * .5f)
    canvas.scale(side / 180f, side / 180f)
    canvas.clipRect(0f, 0f, 180f, 180f)
    paintAt(canvas, glow, 90.0, 89.0, 90.0)
    for (i in 0 until 29) {
      val f = (i * .618 + t * .09) % 1.0
      val a = i * 2.39 + f * .42
      val d = 76 * (.48 + .65 * f)
      val pulse = sin(f * PI)
      val r = if (i % 3 == 0) 5.0 else 1.75
      paintAt(canvas, ray, 90 + cos(a) * d, 89 + sin(a) * d, r * pulse * 1.8, pulse * .92)
    }
    canvas.save()
    canvas.translate(90f, 89f)
    val scale = (.7 + .3 * ease(t * 1.4)).toFloat()
    canvas.scale(scale, scale)
    canvas.rotate(Math.toDegrees(-.8 * (1 - ease(t / 1.5)) + .05 * sin(.92 * t) + b * .14).toFloat())
    canvas.save()
    canvas.rotate(Math.toDegrees(t * .06 + ease(ripple / 2.35) * PI * 2).toFloat())
    paintAt(canvas, orbit, 0.0, 0.0, 90.0)
    canvas.restore()
    paintAt(canvas, star, 0.0, 0.0, 90.0)
    canvas.restore()
    paintAt(canvas, flash, 90.0, 25.0, (6 + 4 * sin(2.6 * t)) * 1.8)
    paintAt(canvas, flash, 136.0, 135.0, (5 - 3 * sin(2.6 * t)) * 1.8)
    if (ripple < 2.35) {
      val u = min(1.0, ripple / 1.7)
      paintAt(canvas, trail, x + (u - .39) * 193 - 30, y - 52 * sin(u * PI) + 38, 90.0, b)
    }
    canvas.restore()
    if (running && isShown) postInvalidateOnAnimation()
  }
}
