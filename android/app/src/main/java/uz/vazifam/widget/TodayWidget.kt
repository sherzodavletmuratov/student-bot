package uz.vazifam.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import java.time.LocalDate

enum class Kind(val layout: Int, val ringDp: Int, val maxRowsCap: Int) {
    LIST(R.layout.widget_today, 60, 7),
    WIDE(R.layout.widget_wide, 84, 4),
    SMALL(R.layout.widget_small, 88, 0),
}

open class BaseWidget(private val kind: Kind) : AppWidgetProvider() {

    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { render(ctx, mgr, it, kind) }
        Sched.now(ctx)
    }

    override fun onEnabled(ctx: Context) {
        Sched.periodic(ctx)
    }

    override fun onDisabled(ctx: Context) {
        if (!hasAny(ctx)) Sched.cancel(ctx)
    }

    override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, newOptions: Bundle) {
        render(ctx, mgr, id, kind)
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == ACTION_REFRESH) Sched.now(ctx)
        super.onReceive(ctx, intent)
    }

    companion object {
        const val ACTION_REFRESH = "uz.vazifam.widget.REFRESH"

        private val ROWS = arrayOf(
            intArrayOf(R.id.r1, R.id.r1_dot, R.id.r1_t, R.id.r1_tm),
            intArrayOf(R.id.r2, R.id.r2_dot, R.id.r2_t, R.id.r2_tm),
            intArrayOf(R.id.r3, R.id.r3_dot, R.id.r3_t, R.id.r3_tm),
            intArrayOf(R.id.r4, R.id.r4_dot, R.id.r4_t, R.id.r4_tm),
            intArrayOf(R.id.r5, R.id.r5_dot, R.id.r5_t, R.id.r5_tm),
            intArrayOf(R.id.r6, R.id.r6_dot, R.id.r6_t, R.id.r6_tm),
            intArrayOf(R.id.r7, R.id.r7_dot, R.id.r7_t, R.id.r7_tm),
        )
        private val DAYS = arrayOf("Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba")
        private val MONTHS = arrayOf("yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek")

        // Database quadrant -> colour (same palette as the website)
        private fun quadrantColor(q: Int): Int = when (q) {
            1 -> 0xFFD64545.toInt()
            3 -> 0xFFE5A12B.toInt()
            2 -> 0xFF4C6EF5.toInt()
            else -> 0xFF8A93A0.toInt()
        }

        private val PROVIDERS = listOf(
            TodayWidget::class.java to Kind.LIST,
            TodayWidgetWide::class.java to Kind.WIDE,
            TodayWidgetSmall::class.java to Kind.SMALL,
        )

        fun hasAny(ctx: Context): Boolean {
            val mgr = AppWidgetManager.getInstance(ctx)
            return PROVIDERS.any { (cls, _) -> mgr.getAppWidgetIds(ComponentName(ctx, cls)).isNotEmpty() }
        }

        fun updateAll(ctx: Context) {
            val mgr = AppWidgetManager.getInstance(ctx)
            for ((cls, kind) in PROVIDERS) {
                mgr.getAppWidgetIds(ComponentName(ctx, cls)).forEach { render(ctx, mgr, it, kind) }
            }
        }

        private fun render(ctx: Context, mgr: AppWidgetManager, id: Int, kind: Kind) {
            val rv = RemoteViews(ctx.packageName, kind.layout)
            val hDp = mgr.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 200)
            val maxRows = when (kind) {
                Kind.LIST -> ((hDp - 112) / 30).coerceIn(1, kind.maxRowsCap)
                Kind.WIDE -> ((hDp - 28) / 30).coerceIn(1, kind.maxRowsCap)
                Kind.SMALL -> 0
            }

            val now = LocalDate.now()
            val dateLine = "${DAYS[now.dayOfWeek.value % 7]}, ${now.dayOfMonth} ${MONTHS[now.monthValue - 1]}"

            val key = Prefs.key(ctx)
            val cached = Prefs.cache(ctx)?.let { runCatching { Today.parse(it) }.getOrNull() }
            // After midnight the cached list belongs to yesterday: do not show it as today's.
            val data = if (cached != null && cached.date == now.toString()) cached else null
            val items = data?.items ?: emptyList()

            rv.setImageViewBitmap(R.id.ring, Ring.draw(ctx, data?.done ?: 0, items.size, kind.ringDp))
            rv.setTextViewText(R.id.title, "Bugun")
            val sub = when {
                kind == Kind.SMALL -> if (items.isNotEmpty()) "ta qoldi" else if ((data?.done ?: 0) > 0) "bajarildi ✓" else dateLine
                items.isNotEmpty() -> "$dateLine · ${items.size} ta qoldi"
                else -> dateLine
            }
            rv.setTextViewText(R.id.sub, sub)

            for (i in ROWS.indices) {
                val r = ROWS[i]
                if (i < maxRows && i < items.size) {
                    val item = items[i]
                    rv.setViewVisibility(r[0], View.VISIBLE)
                    rv.setTextColor(r[1], quadrantColor(item.quadrant))
                    rv.setTextViewText(r[2], (if (item.isSub) "↳ " else "") + item.title)
                    rv.setTextViewText(r[3], item.time ?: "")
                    rv.setViewVisibility(r[3], if (item.time != null) View.VISIBLE else View.GONE)
                } else {
                    rv.setViewVisibility(r[0], View.GONE)
                }
            }

            val err = Prefs.error(ctx)
            val msg: String = when {
                key == null -> "Ilovani oching va kalitni kiriting"
                data == null && err != null -> err
                data == null -> "Yangilanmoqda…"
                items.isEmpty() -> if ((data?.done ?: 0) > 0) "Hammasi bajarildi ✓" else "Bugunga vazifa yo'q"
                else -> ""
            }
            val showMsg = if (kind == Kind.SMALL) (key == null || (data == null && err != null)) else msg.isNotEmpty()
            rv.setTextViewText(R.id.msg, msg)
            rv.setViewVisibility(R.id.msg, if (showMsg) View.VISIBLE else View.GONE)

            val extra = if (kind == Kind.SMALL) 0 else items.size - maxRows
            rv.setTextViewText(R.id.more, if (extra > 0) "+$extra yana" else "")
            rv.setViewVisibility(R.id.more, if (extra > 0) View.VISIBLE else View.GONE)

            val late = data?.late ?: 0
            rv.setTextViewText(R.id.late, if (late > 0) "⚠ $late ta kechikkan" else "")
            rv.setViewVisibility(R.id.late, if (late > 0) View.VISIBLE else View.GONE)

            val open = if (key == null) Intent(ctx, MainActivity::class.java) else Intent(Intent.ACTION_VIEW, Uri.parse(SITE))
            val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            rv.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(ctx, 0, open, flags))
            val refresh = Intent(ctx, TodayWidget::class.java).setAction(ACTION_REFRESH)
            rv.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(ctx, 1, refresh, flags))

            mgr.updateAppWidget(id, rv)
        }
    }
}

class TodayWidget : BaseWidget(Kind.LIST)
class TodayWidgetWide : BaseWidget(Kind.WIDE)
class TodayWidgetSmall : BaseWidget(Kind.SMALL)
