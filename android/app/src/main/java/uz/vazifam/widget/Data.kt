package uz.vazifam.widget

import android.content.Context
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

const val ENDPOINT = "https://ngcvqwtvztcvebgnacpl.supabase.co/functions/v1/widget"
const val SITE = "https://student-bot-kappa.vercel.app"

class BadKeyException : IOException("Kalit noto'g'ri")

data class Item(val title: String, val time: String?, val quadrant: Int, val isSub: Boolean)

data class Today(val date: String, val items: List<Item>, val done: Int, val late: Int) {
    companion object {
        fun parse(json: String): Today {
            val o = JSONObject(json)
            val arr = o.getJSONArray("open")
            val list = ArrayList<Item>()
            for (i in 0 until arr.length()) {
                val r = arr.getJSONObject(i)
                list.add(
                    Item(
                        title = r.getString("t"),
                        time = if (r.isNull("tm")) null else r.getString("tm"),
                        quadrant = r.optInt("q", 4),
                        isSub = r.optBoolean("s", false),
                    )
                )
            }
            return Today(o.getString("date"), list, o.optInt("done", 0), o.optInt("late", 0))
        }
    }
}

object Api {
    fun fetch(key: String): String {
        val c = URL(ENDPOINT).openConnection() as HttpURLConnection
        try {
            c.requestMethod = "GET"
            c.setRequestProperty("x-widget-key", key)
            c.connectTimeout = 15000
            c.readTimeout = 15000
            val code = c.responseCode
            if (code == 403) throw BadKeyException()
            if (code != 200) throw IOException("HTTP $code")
            return c.inputStream.bufferedReader().use { it.readText() }
        } finally {
            c.disconnect()
        }
    }
}

object Prefs {
    private fun sp(ctx: Context) = ctx.applicationContext.getSharedPreferences("vazifam", Context.MODE_PRIVATE)
    fun key(ctx: Context): String? = sp(ctx).getString("key", null)?.takeIf { it.isNotBlank() }
    fun setKey(ctx: Context, k: String) = sp(ctx).edit().putString("key", k.trim()).apply()
    fun cache(ctx: Context): String? = sp(ctx).getString("cache", null)
    fun setCache(ctx: Context, s: String) = sp(ctx).edit().putString("cache", s).apply()
    fun error(ctx: Context): String? = sp(ctx).getString("error", null)
    fun setError(ctx: Context, e: String?) = sp(ctx).edit().putString("error", e).apply()
}
