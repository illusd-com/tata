package cc.huhm.tata

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import cc.huhm.tata.data.Api
import cc.huhm.tata.data.SessionStore
import cc.huhm.tata.record.RecordingHub
import org.maplibre.android.MapLibre

class TataApp : Application() {
    lateinit var session: SessionStore
    lateinit var api: Api
    lateinit var hub: RecordingHub

    override fun onCreate() {
        super.onCreate()
        MapLibre.getInstance(this)
        session = SessionStore(this)
        api = Api(BuildConfig.API_BASE_URL.trimEnd('/')) { session.token.value }
        hub = RecordingHub(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL, "爬山紀錄", NotificationManager.IMPORTANCE_LOW)
            channel.description = "紀錄進行時顯示"
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    companion object {
        const val CHANNEL = "recording"
    }
}

fun Context.tata(): TataApp = applicationContext as TataApp
