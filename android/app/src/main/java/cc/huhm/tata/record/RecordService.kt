package cc.huhm.tata.record

import android.annotation.SuppressLint
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import cc.huhm.tata.MainActivity
import cc.huhm.tata.R
import cc.huhm.tata.TataApp
import cc.huhm.tata.tata
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority

class RecordService : Service(), LocationListener, SensorEventListener {
    private var baseline: Float? = null
    private lateinit var locationManager: LocationManager
    private lateinit var sensorManager: SensorManager
    private val fused by lazy { LocationServices.getFusedLocationProviderClient(this) }
    private val fusedCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            result.locations.forEach { accept(it) }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(7, notification())
        when (intent?.action) {
            ACTION_STOP -> {
                stopSensors()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_PAUSE -> tata().hub.pause()
            ACTION_RESUME -> tata().hub.resume()
            else -> startSensors()
        }
        return START_STICKY
    }

    @SuppressLint("MissingPermission")
    private fun startSensors() {
        locationManager = getSystemService(LocationManager::class.java)
        sensorManager = getSystemService(SensorManager::class.java)
        val hub = tata().hub
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 4000L)
            .setMinUpdateIntervalMillis(3000L)
            .setMinUpdateDistanceMeters(5f)
            .build()
        try {
            fused.requestLocationUpdates(request, fusedCallback, Looper.getMainLooper())
        } catch (_: Exception) {
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 4000L, 5f, this, Looper.getMainLooper())
            } else hub.error.value = "請開啟定位後再紀錄。"
        }
        val counter = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
        if (counter != null) {
            sensorManager.registerListener(this, counter, SensorManager.SENSOR_DELAY_UI)
        } else {
            hub.setSteps(hub.steps.value, true, "這台裝置沒有計步器，改以距離估算")
        }
    }

    private fun stopSensors() {
        fused.removeLocationUpdates(fusedCallback)
        if (::locationManager.isInitialized) locationManager.removeUpdates(this)
        if (::sensorManager.isInitialized) sensorManager.unregisterListener(this)
    }

    override fun onDestroy() {
        stopSensors()
        super.onDestroy()
    }

    override fun onLocationChanged(location: Location) = accept(location)

    private fun accept(location: Location) {
        if (location.hasAccuracy() && location.accuracy > 40f) return
        val mock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) location.isMock else @Suppress("DEPRECATION") location.isFromMockProvider
        tata().hub.addPoint(
            location.latitude,
            location.longitude,
            if (location.hasAltitude()) location.altitude else null,
            if (location.hasAccuracy()) location.accuracy.toDouble() else null,
            mock,
        )
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (event.sensor.type != Sensor.TYPE_STEP_COUNTER) return
        val total = event.values.firstOrNull() ?: return
        if (baseline == null) baseline = total
        val count = (total - (baseline ?: total)).toInt().coerceAtLeast(0)
        tata().hub.setSteps(count, false, "計步感測器")
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private fun notification(): Notification {
        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, TataApp.CHANNEL)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(getString(R.string.recording))
            .setContentText(getString(R.string.recording_text))
            .setContentIntent(open)
            .setOngoing(true)
            .build()
    }

    companion object {
        const val ACTION_START = "cc.huhm.tata.START"
        const val ACTION_PAUSE = "cc.huhm.tata.PAUSE"
        const val ACTION_RESUME = "cc.huhm.tata.RESUME"
        const val ACTION_STOP = "cc.huhm.tata.STOP"
    }
}
