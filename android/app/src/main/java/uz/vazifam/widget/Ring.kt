package uz.vazifam.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface

object Ring {
    /** Progress ring (done / total) with the number of open tasks in the middle. */
    fun draw(ctx: Context, done: Int, open: Int, dp: Int): Bitmap {
        val d = ctx.resources.displayMetrics.density
        val s = (dp * d).toInt().coerceAtLeast(8)
        val bmp = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val stroke = (if (dp >= 70) 8f else 6f) * d
        val pad = stroke / 2f + d
        val r = RectF(pad, pad, s - pad, s - pad)
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = stroke
            strokeCap = Paint.Cap.ROUND
        }
        p.color = ctx.getColor(R.color.track)
        c.drawArc(r, 0f, 360f, false, p)
        val total = done + open
        if (total > 0 && done > 0) {
            p.color = ctx.getColor(R.color.acc)
            c.drawArc(r, -90f, 360f * done / total, false, p)
        }
        val t = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = ctx.getColor(R.color.ink)
            textSize = s * (if (open >= 10) 0.40f else 0.52f)
            typeface = Typeface.DEFAULT_BOLD
            textAlign = Paint.Align.CENTER
        }
        val y = s / 2f - (t.descent() + t.ascent()) / 2f
        c.drawText(open.toString(), s / 2f, y, t)
        return bmp
    }
}
