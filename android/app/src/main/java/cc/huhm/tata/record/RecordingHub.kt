package cc.huhm.tata.record

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

class RecordingHub(context: Context) {
    private val file = File(context.filesDir, "active-hike.json")
    private val cache = File(context.filesDir, "hikes-cache.json")
    val status = MutableStateFlow("idle")
    val title = MutableStateFlow("")
    val hikeId = MutableStateFlow<String?>(null)
    val startedAt = MutableStateFlow(0L)
    val pauseAccum = MutableStateFlow(0L)
    val pausedAt = MutableStateFlow<Long?>(null)
    val points = MutableStateFlow<List<Point>>(emptyList())
    val synced = MutableStateFlow(0)
    val steps = MutableStateFlow(0)
    val stepsEstimated = MutableStateFlow(true)
    val stepSource = MutableStateFlow("以距離估算")
    val error = MutableStateFlow("")

    init { restore() }

    fun begin(name: String) {
        status.value = "recording"
        title.value = name
        hikeId.value = null
        startedAt.value = System.currentTimeMillis()
        pauseAccum.value = 0
        pausedAt.value = null
        points.value = emptyList()
        synced.value = 0
        steps.value = 0
        stepsEstimated.value = true
        stepSource.value = "以距離估算"
        error.value = ""
        persist()
    }

    fun pause() {
        if (status.value != "recording") return
        status.value = "paused"
        pausedAt.value = System.currentTimeMillis()
        persist()
    }

    fun resume() {
        if (status.value != "paused") return
        val extra = pausedAt.value?.let { System.currentTimeMillis() - it } ?: 0
        pauseAccum.value += extra
        pausedAt.value = null
        status.value = "recording"
        persist()
    }

    fun finishLocal() {
        status.value = "idle"
        file.delete()
    }

    fun addPoint(lat: Double, lng: Double, ele: Double?, accuracy: Double?, mock: Boolean) {
        if (status.value != "recording") return
        val now = System.currentTimeMillis()
        val last = points.value.lastOrNull()
        if (last != null && now - last.ts < 4000) return
        points.value = points.value + Point(lat, lng, ele, accuracy, now, mock)
        if (stepsEstimated.value) steps.value = (distanceMeters() / 0.75).toInt()
        persist()
    }

    fun setSteps(count: Int, estimated: Boolean, source: String) {
        steps.value = count
        stepsEstimated.value = estimated
        stepSource.value = source
    }

    fun movingMs(now: Long = System.currentTimeMillis()): Long {
        if (startedAt.value == 0L) return 0
        val pause = pauseAccum.value + (pausedAt.value?.let { now - it } ?: 0)
        return (now - startedAt.value - pause).coerceAtLeast(0)
    }

    fun distanceMeters(): Double {
        var sum = 0.0
        val list = points.value
        for (i in 1 until list.size) {
            val d = haversine(list[i - 1].lat, list[i - 1].lng, list[i].lat, list[i].lng)
            val dt = (list[i].ts - list[i - 1].ts) / 1000.0
            if (d >= 3 && dt > 0 && d / dt <= 15) sum += d
        }
        return sum
    }

    fun gainMeters(): Double {
        var gain = 0.0
        val list = points.value
        for (i in 1 until list.size) {
            val a = list[i - 1].ele ?: continue
            val b = list[i].ele ?: continue
            val de = b - a
            if (de in 2.0..40.0) gain += de
        }
        return gain
    }

    fun unsynced(): List<Point> = points.value.drop(synced.value)

    fun markSynced(id: String, count: Int) {
        hikeId.value = id
        synced.value = count
        persist()
    }

    fun saveHikeCache(json: String) {
        cache.writeText(json)
    }

    fun readHikeCache(): String? = cache.takeIf { it.exists() }?.readText()

    private fun persist() {
        val arr = JSONArray()
        points.value.forEach { point ->
            arr.put(JSONObject().put("lat", point.lat).put("lng", point.lng).put("ele", point.ele).put("accuracy", point.accuracy).put("ts", point.ts).put("mock", point.mock))
        }
        val obj = JSONObject()
            .put("status", status.value)
            .put("title", title.value)
            .put("hikeId", hikeId.value)
            .put("startedAt", startedAt.value)
            .put("pauseAccum", pauseAccum.value)
            .put("pausedAt", pausedAt.value)
            .put("synced", synced.value)
            .put("steps", steps.value)
            .put("stepsEstimated", stepsEstimated.value)
            .put("stepSource", stepSource.value)
            .put("points", arr)
        file.writeText(obj.toString())
    }

    private fun restore() {
        if (!file.exists()) return
        val obj = JSONObject(file.readText())
        status.value = obj.optString("status", "idle")
        title.value = obj.optString("title")
        hikeId.value = obj.optString("hikeId").ifBlank { null }
        startedAt.value = obj.optLong("startedAt")
        pauseAccum.value = obj.optLong("pauseAccum")
        pausedAt.value = if (obj.isNull("pausedAt")) null else obj.optLong("pausedAt")
        synced.value = obj.optInt("synced")
        steps.value = obj.optInt("steps")
        stepsEstimated.value = obj.optBoolean("stepsEstimated", true)
        stepSource.value = obj.optString("stepSource", "以距離估算")
        val arr = obj.optJSONArray("points") ?: JSONArray()
        points.value = buildList {
            for (i in 0 until arr.length()) {
                val p = arr.getJSONObject(i)
                add(Point(p.getDouble("lat"), p.getDouble("lng"), if (p.isNull("ele")) null else p.optDouble("ele"), if (p.isNull("accuracy")) null else p.optDouble("accuracy"), p.getLong("ts"), p.optBoolean("mock")))
            }
        }
    }
}

data class Point(val lat: Double, val lng: Double, val ele: Double?, val accuracy: Double?, val ts: Long, val mock: Boolean)

fun haversine(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
    val p = Math.PI / 180
    val dLat = (lat2 - lat1) * p
    val dLng = (lng2 - lng1) * p
    val s = sin(dLat / 2) * sin(dLat / 2) + cos(lat1 * p) * cos(lat2 * p) * sin(dLng / 2) * sin(dLng / 2)
    return 2 * 6371000 * asin(min(1.0, sqrt(s)))
}
