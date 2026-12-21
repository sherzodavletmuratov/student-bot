package uz.vazifam.widget

import android.app.Activity
import android.graphics.Typeface
import android.os.Bundle
import android.text.InputType
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import kotlin.concurrent.thread

class MainActivity : Activity() {
    private lateinit var status: TextView
    private lateinit var input: EditText

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val d = resources.displayMetrics.density
        fun dp(v: Int) = (v * d).toInt()

        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(48), dp(24), dp(24))
        }
        val title = TextView(this)
        title.text = "Vazifam vidjet"
        title.textSize = 26f
        title.setTypeface(title.typeface, Typeface.BOLD)
        col.addView(title)

        val lead = TextView(this)
        lead.text = "Bosh ekranda bugungi vazifalarni ko'rsatadi."
        lead.textSize = 14f
        lead.setPadding(0, dp(4), 0, dp(24))
        col.addView(lead)

        input = EditText(this)
        input.hint = "Vidjet kaliti"
        input.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        input.setSingleLine()
        col.addView(input)

        val btn = Button(this)
        btn.text = "Saqlash va tekshirish"
        btn.setOnClickListener { save() }
        col.addView(btn)

        status = TextView(this)
        status.textSize = 14f
        status.setPadding(0, dp(12), 0, dp(24))
        col.addView(status)

        val help = TextView(this)
        help.textSize = 14f
        help.text = "Vidjetni qo'shish:\n" +
            "1. Bosh ekranda bo'sh joyni bosib turing\n" +
            "2. Vidjetlar, keyin \"Vazifam vidjet\"\n" +
            "3. Ekranga qo'ying, kerak bo'lsa o'lchamini sozlang\n\n" +
            "Xiaomi (HyperOS) uchun, aks holda vidjet yangilanmay qoladi:\n" +
            "Sozlamalar, Ilovalar, Vazifam vidjet: Avtoishga tushirish yoqing; " +
            "Batareya bo'limida \"Cheklovlarsiz\" ni tanlang."
        col.addView(help)

        val scroll = ScrollView(this)
        scroll.addView(col)
        setContentView(scroll)
        refreshStatus()
    }

    private fun refreshStatus() {
        status.text = if (Prefs.key(this) != null) "Kalit saqlangan." else "Kalit hali kiritilmagan."
    }

    private fun save() {
        val k = input.text.toString().trim()
        if (k.isEmpty()) {
            status.text = "Kalitni kiriting."
            return
        }
        Prefs.setKey(this, k)
        input.setText("")
        status.text = "Tekshirilmoqda…"
        thread {
            val msg = try {
                val txt = Api.fetch(k)
                val t = Today.parse(txt)
                Prefs.setCache(this, txt)
                Prefs.setError(this, null)
                "Ishladi ✓ Bugun ${t.items.size} ta vazifa."
            } catch (e: BadKeyException) {
                Prefs.setKey(this, "")
                "Kalit noto'g'ri. Qayta kiriting."
            } catch (e: Exception) {
                "Ulanib bo'lmadi: ${e.message}"
            }
            Sched.periodic(this)
            TodayWidget.updateAll(this)
            runOnUiThread { status.text = msg }
        }
    }
}
