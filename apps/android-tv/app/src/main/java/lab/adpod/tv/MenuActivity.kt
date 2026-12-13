package lab.adpod.tv

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** A plain list of streams. Default focus handling already suits a D-pad. */
class MenuActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val list = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(96, 54, 96, 54) // Keep clear of TV overscan.
        }
        list.addView(TextView(this).apply {
            text = getString(R.string.menu_hint, BuildConfig.LAB_URL)
            textSize = 18f
        })
        for (stream in Stream.entries) {
            for (profile in Profile.entries) {
                list.addView(Button(this).apply {
                    text = getString(R.string.with_profile, getString(stream.label), profile.id)
                    setOnClickListener { startActivity(playerIntent(this@MenuActivity, stream, profile)) }
                })
            }
        }
        setContentView(ScrollView(this).apply { addView(list) })
        list.getChildAt(1).requestFocus()
    }
}

enum class Stream(val label: Int) {
    LAB_VMAP(R.string.lab_vmap),
    LAB_LIVE(R.string.lab_live),
    GOOGLE_VMAP(R.string.google_vmap),
}

private const val EXTRA_STREAM = "stream"
private const val EXTRA_PROFILE = "profile"

fun playerIntent(from: Activity, stream: Stream, profile: Profile): Intent =
    Intent(from, PlayerActivity::class.java).putExtra(EXTRA_STREAM, stream.name).putExtra(EXTRA_PROFILE, profile.name)

fun Intent.stream(): Stream = Stream.valueOf(getStringExtra(EXTRA_STREAM) ?: Stream.LAB_VMAP.name)
fun Intent.profile(): Profile = Profile.valueOf(getStringExtra(EXTRA_PROFILE) ?: Profile.TUNED.name)
