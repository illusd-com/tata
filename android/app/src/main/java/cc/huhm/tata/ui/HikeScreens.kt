package cc.huhm.tata.ui

import android.Manifest
import android.content.Intent
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.navigation.NavHostController
import cc.huhm.tata.record.Point
import cc.huhm.tata.record.RecordService
import cc.huhm.tata.tata
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

@Composable
fun RecordScreen(nav: NavHostController) {
    val context = LocalContext.current
    val app = context.tata()
    val hub = app.hub
    val status by hub.status.collectAsState()
    val points by hub.points.collectAsState()
    val steps by hub.steps.collectAsState()
    val source by hub.stepSource.collectAsState()
    val error by hub.error.collectAsState()
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    val scope = rememberScope()
    val permissions = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        if (granted[Manifest.permission.ACCESS_FINE_LOCATION] == true) startRecording(context)
        else app.hub.error.value = "需要定位才能紀錄。"
    }
    LaunchedEffect(status) {
        if (status == "idle") return@LaunchedEffect
        while (true) {
            delay(15000)
            syncHike(app, null)
            now = System.currentTimeMillis()
        }
    }
    LaunchedEffect(status) {
        while (status != "idle") {
            delay(1000)
            now = System.currentTimeMillis()
        }
    }
    Page {
        ScreenTitle("紀錄", "把這段路留下來")
        BeamCard(active = status == "recording", modifier = Modifier.fillMaxWidth()) {
            Text(formatDuration(hub.movingMs(now)), color = Paper, fontSize = 28.sp)
            Text("時間", color = Paper.copy(0.7f), fontSize = 12.sp)
            Spacer(Modifier.height(8.dp))
            Text("${formatMeters(hub.distanceMeters())} · 爬升 ${hub.gainMeters().toInt()} 公尺 · $steps 步", color = Paper)
            Text(source, color = Paper.copy(0.65f), fontSize = 12.sp)
        }
        Spacer(Modifier.height(12.dp))
        TrackMap(segments = listOf(points.map { it.lat to it.lng }))
        Spacer(Modifier.height(12.dp))
        if (status == "idle") {
            Button(onClick = {
                val needed = buildList {
                    add(Manifest.permission.ACCESS_FINE_LOCATION)
                    add(Manifest.permission.ACCESS_COARSE_LOCATION)
                    add(Manifest.permission.ACTIVITY_RECOGNITION)
                    if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS)
                }
                permissions.launch(needed.toTypedArray())
            }, colors = ButtonDefaults.buttonColors(containerColor = Sand, contentColor = Ink)) { Text("開始紀錄") }
        } else {
            RowGap {
                Button(onClick = {
                    val action = if (status == "recording") RecordService.ACTION_PAUSE else RecordService.ACTION_RESUME
                    context.startService(Intent(context, RecordService::class.java).setAction(action))
                    scope.launch { syncHike(app, if (status == "recording") "pause" else "resume") }
                }) { Text(if (status == "recording") "暫停" else "繼續") }
                Button(onClick = {
                    scope.launch {
                        val id = syncHike(app, "finish")
                        context.startService(Intent(context, RecordService::class.java).setAction(RecordService.ACTION_STOP))
                        hub.finishLocal()
                        if (id != null) nav.navigate("hike/$id")
                    }
                }, colors = ButtonDefaults.buttonColors(containerColor = Sand, contentColor = Ink)) { Text("結束") }
            }
        }
        if (error.isNotBlank()) Text(error, color = Sand)
        Spacer(Modifier.height(8.dp))
        Text("已儲存的紀錄", color = Mist, modifier = Modifier.clickable { nav.navigate("hikes") })
    }
}

private fun startRecording(context: android.content.Context) {
    val app = context.tata()
    val title = "紀錄 " + java.text.SimpleDateFormat("M/d HH:mm", java.util.Locale.TAIWAN).format(java.util.Date())
    app.hub.begin(title)
    ContextCompat.startForegroundService(context, Intent(context, RecordService::class.java).setAction(RecordService.ACTION_START))
}

suspend fun syncHike(app: cc.huhm.tata.TataApp, action: String?): String? {
    val hub = app.hub
    if (hub.status.value == "idle" && action == null) return hub.hikeId.value
    return try {
        var id = hub.hikeId.value
        if (id == null) {
            val created = app.api.post("/api/hikes", JSONObject().put("title", hub.title.value).put("startedAt", Instant.ofEpochMilli(hub.startedAt.value).toString()))
            id = created.getJSONObject("hike").getString("id")
        }
        val fresh = hub.unsynced()
        val points = JSONArray()
        fresh.forEach { point -> points.put(pointJson(point)) }
        val body = JSONObject().put("title", hub.title.value).put("steps", hub.steps.value).put("stepsEstimated", hub.stepsEstimated.value).put("points", points)
        if (action != null) body.put("action", action)
        app.api.patch("/api/hikes/$id", body)
        hub.markSynced(id, hub.points.value.size)
        hub.error.value = ""
        id
    } catch (err: Exception) {
        hub.error.value = err.message ?: "同步失敗，紀錄先留在這台裝置。"
        hub.hikeId.value
    }
}

private fun pointJson(point: Point) = JSONObject()
    .put("lat", point.lat)
    .put("lng", point.lng)
    .put("ele", point.ele ?: JSONObject.NULL)
    .put("accuracy", point.accuracy ?: JSONObject.NULL)
    .put("ts", Instant.ofEpochMilli(point.ts).toString())
    .put("mock", point.mock)

@Composable
fun HikeListScreen(nav: NavHostController) {
    val app = LocalContext.current.tata()
    var hikes by remember { mutableStateOf(JSONArray()) }
    var note by remember { mutableStateOf("") }
    LaunchedEffect(Unit) {
        try {
            val res = app.api.get("/api/hikes")
            hikes = res.optJSONArray("hikes") ?: JSONArray()
            app.hub.saveHikeCache(res.toString())
        } catch (err: Exception) {
            val cached = app.hub.readHikeCache()
            if (cached != null) {
                hikes = JSONObject(cached).optJSONArray("hikes") ?: JSONArray()
                note = "離線中，顯示上次同步的紀錄。"
            } else note = err.message ?: "讀不到紀錄"
        }
    }
    Page {
        ScreenTitle("紀錄", "你的路線")
        if (note.isNotBlank()) Text(note, color = Sand)
        for (i in 0 until hikes.length()) {
            val hike = hikes.getJSONObject(i)
            Glass(Modifier.fillMaxWidth().clickable { nav.navigate("hike/${hike.getString("id")}") }.paddingNote()) {
                Text(hike.optString("title"), color = Paper)
                Text("${formatMeters(hike.optDouble("distanceM"))} · 爬升 ${hike.optDouble("elevationGainM").toInt()} 公尺", color = Paper.copy(0.75f))
            }
            Spacer(Modifier.height(10.dp))
        }
    }
}

@Composable
fun HikeDetailScreen(nav: NavHostController, id: String) {
    val context = LocalContext.current
    val app = context.tata()
    var hike by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf("") }
    var playing by remember { mutableStateOf(false) }
    var index by remember { mutableIntStateOf(0) }
    var mapNote by remember { mutableStateOf("") }
    val cache = remember(id) { java.io.File(context.filesDir, "hike-$id.json") }
    val flat = hike?.let { segmentsOf(it).flatten() } ?: emptyList()
    LaunchedEffect(playing, flat.size) {
        if (!playing || flat.size < 2) return@LaunchedEffect
        while (true) {
            kotlinx.coroutines.delay(70)
            index = (index + 1) % flat.size
        }
    }
    LaunchedEffect(id) {
        try {
            val loaded = app.api.get("/api/hikes/$id").getJSONObject("hike")
            hike = loaded
            cache.writeText(loaded.toString())
        } catch (err: Exception) {
            if (cache.exists()) {
                hike = JSONObject(cache.readText())
                error = "這是離線保存的版本。"
            } else error = err.message ?: "讀不到這筆紀錄"
        }
    }
    Page {
        if (error.isNotBlank()) Text(error, color = Sand)
        val item = hike ?: return@Page
        ScreenTitle(if (item.optBoolean("clean")) "可拿來驗證實地" else "這筆紀錄有問題", item.optString("title"))
        if (item.optString("issue").isNotBlank()) Text(item.optString("issue"), color = Sand)
        Text("${formatDuration(item.optLong("durationMs"))} · ${formatMeters(item.optDouble("distanceM"))} · 爬升 ${item.optDouble("elevationGainM").toInt()} 公尺", color = Paper)
        val steps = if (item.isNull("steps")) "—" else item.optInt("steps").toString()
        Text(if (item.optBoolean("stepsEstimated")) "步數 $steps（估算）" else "步數 $steps", color = Paper.copy(0.75f))
        Spacer(Modifier.height(8.dp))
        val points = segmentsOf(item)
        TrackMap(segments = points, pin = if (playing) flat.getOrNull(index) else null)
        RowGap {
            Button(onClick = { index = 0; playing = !playing }, colors = ButtonDefaults.buttonColors(containerColor = Sand, contentColor = Ink)) {
                Text(if (playing) "暫停重播" else "重播路線")
            }
            Button(onClick = {
                val start = flat.firstOrNull() ?: return@Button
                mapNote = "正在下載附近圖磚…"
                downloadMapArea(context, start.first, start.second) { mapNote = it }
            }) { Text("下載這附近的地圖") }
        }
        if (mapNote.isNotBlank()) Text(mapNote, color = Paper.copy(0.75f))
        Spacer(Modifier.height(12.dp))
        Glass(Modifier.fillMaxWidth()) {
            Text("分享給信任的朋友", color = Paper)
            Text("預設只有你看得到。住家半徑內的點在分享時會被拿掉。", color = Paper.copy(0.75f), fontSize = 13.sp)
            Spacer(Modifier.height(8.dp))
            val token = item.optString("shareToken")
            Button(onClick = {
                val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Main)
                scope.launch {
                    val res = app.api.post("/api/hikes/$id/share", JSONObject().put("enabled", token.isBlank()))
                    hike = res.getJSONObject("hike")
                }
            }, colors = ButtonDefaults.buttonColors(containerColor = Sand, contentColor = Ink)) {
                Text(if (token.isBlank()) "建立分享連結" else "關閉分享")
            }
            if (token.isNotBlank()) {
                val link = "${cc.huhm.tata.BuildConfig.API_BASE_URL.trimEnd('/')}/s/$token"
                Text(link, color = Mist, modifier = Modifier.clickable {
                    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link)
                    context.startActivity(Intent.createChooser(send, "分享路線"))
                })
            }
        }
        Spacer(Modifier.height(8.dp))
        Text("用這筆紀錄發文", color = Mist, modifier = Modifier.clickable { nav.navigate("compose") })
    }
}

fun segmentsOf(hike: JSONObject): List<List<Pair<Double, Double>>> {
    val segs = hike.optJSONArray("segments") ?: return emptyList()
    return buildList {
        for (i in 0 until segs.length()) {
            val seg = segs.optJSONArray(i) ?: continue
            add(buildList {
                for (j in 0 until seg.length()) {
                    val p = seg.getJSONObject(j)
                    add(p.getDouble("lat") to p.getDouble("lng"))
                }
            })
        }
    }
}

private fun Modifier.paddingNote() = this
