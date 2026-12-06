package cc.huhm.tata.ui

import android.content.Intent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.navigation.NavHostController
import cc.huhm.tata.data.objects
import cc.huhm.tata.tata
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@Composable
fun MountainListScreen(nav: NavHostController) {
    val app = LocalContext.current.tata()
    var q by remember { mutableStateOf("") }
    var places by remember { mutableStateOf(JSONArray()) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(q) {
        try {
            places = app.api.get("/api/places?q=" + java.net.URLEncoder.encode(q, "UTF-8")).optJSONArray("places") ?: JSONArray()
        } catch (err: Exception) { error = err.message ?: "讀不到山岳" }
    }
    Page {
        ScreenTitle("山岳", "臺灣的山與景")
        Field(q, { q = it }, "搜尋山名")
        if (error.isNotBlank()) Text(error, color = Sand)
        places.objects().forEach { place ->
            Spacer(Modifier.height(8.dp))
            Glass(Modifier.fillMaxWidth().clickable { nav.navigate("mountain/${place.getString("id")}") }) {
                Text(place.optString("name"), color = Paper)
                val elev = if (place.isNull("elevationM")) "" else "${place.optDouble("elevationM").toInt()} m"
                Text("${place.optString("region")} $elev", color = Paper.copy(0.7f), fontSize = 13.sp)
            }
        }
    }
}

@Composable
fun MountainScreen(nav: NavHostController, id: String) {
    val app = LocalContext.current.tata()
    val context = LocalContext.current
    var place by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(id) {
        try { place = app.api.get("/api/places/$id").getJSONObject("place") } catch (err: Exception) { error = err.message ?: "讀不到地點" }
    }
    Page {
        if (error.isNotBlank()) Text(error, color = Sand)
        val item = place ?: return@Page
        ScreenTitle(item.optString("region"), item.optString("name"))
        Text(item.optString("summary"), color = Paper.copy(0.8f))
        if (!item.isNull("elevationM")) Text("海拔 ${item.optDouble("elevationM").toInt()} 公尺", color = Paper)
        TrackMap(pin = item.getDouble("lat") to item.getDouble("lng"))
        Text(item.optString("sourceTitle"), color = Mist, modifier = Modifier.clickable {
            context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(item.optString("sourceUrl"))))
        })
        Spacer(Modifier.height(8.dp))
        Button(onClick = { nav.navigate("compose/${item.getString("id")}/0") }, colors = ButtonDefaults.buttonColors(containerColor = Sand, contentColor = Ink)) { Text("在這裡發文") }
        Button(onClick = { nav.navigate("compose/${item.getString("id")}/1") }) { Text("揪團") }
        Button(onClick = { nav.navigate("partners/${item.getString("id")}") }) { Text("找山友") }
    }
}

@Composable
fun PartnersScreen(nav: NavHostController, placeId: String) {
    val app = LocalContext.current.tata()
    var places by remember { mutableStateOf(JSONArray()) }
    var selected by remember { mutableStateOf(placeId) }
    var partners by remember { mutableStateOf(JSONArray()) }
    var posts by remember { mutableStateOf(JSONArray()) }
    LaunchedEffect(Unit) {
        places = app.api.get("/api/places").optJSONArray("places") ?: JSONArray()
    }
    LaunchedEffect(selected) {
        if (selected.isBlank()) return@LaunchedEffect
        val res = app.api.get("/api/partners?placeId=$selected")
        partners = res.optJSONArray("partners") ?: JSONArray()
        posts = res.optJSONArray("posts") ?: JSONArray()
    }
    Page {
        ScreenTitle("夥伴", "找一起走的人")
        Text("只顯示近期在這個山域有紀錄的人，不會露出當下的精確位置。", color = Paper.copy(0.75f))
        places.objects().take(12).forEach { place ->
            Text(place.optString("name"), color = if (place.optString("id") == selected) Sand else Paper, modifier = Modifier.clickable { selected = place.optString("id") }.fillMaxWidth())
        }
        partners.objects().forEach { partner ->
            val user = partner.getJSONObject("user")
            Spacer(Modifier.height(8.dp))
            Glass(Modifier.fillMaxWidth().clickable { nav.navigate("user/${user.getString("id")}") }) {
                Text(user.optString("name"), color = Paper)
                Text(partner.optString("label"), color = Paper.copy(0.7f), fontSize = 13.sp)
            }
        }
        posts.objects().forEach { PostCard(it, nav) }
    }
}

@Composable
fun SettingsScreen(nav: NavHostController) {
    val context = LocalContext.current
    val app = context.tata()
    var me by remember { mutableStateOf<JSONObject?>(null) }
    var name by remember { mutableStateOf("") }
    var bio by remember { mutableStateOf("") }
    var accent by remember { mutableStateOf("mist") }
    var radius by remember { mutableFloatStateOf(400f) }
    var homeLat by remember { mutableStateOf<Double?>(null) }
    var homeLng by remember { mutableStateOf<Double?>(null) }
    var confirm by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    val scope = rememberScope()
    LaunchedEffect(Unit) {
        try {
            val user = app.api.get("/api/me").getJSONObject("user")
            me = user
            name = user.optString("name")
            bio = user.optString("bio")
            accent = user.optString("accent", "mist")
            radius = user.optDouble("homeRadiusM", 400.0).toFloat()
            homeLat = if (user.isNull("homeLat")) null else user.optDouble("homeLat")
            homeLng = if (user.isNull("homeLng")) null else user.optDouble("homeLng")
        } catch (err: Exception) { message = err.message ?: "請先登入" }
    }
    Page {
        ScreenTitle("設定", name.ifBlank { "我的" })
        if (me == null && message.isNotBlank()) Text(message, color = Sand)
        Field(name, { name = it }, "名字")
        Spacer(Modifier.height(8.dp))
        Field(bio, { bio = it }, "簡介", 3)
        Swatches(accent) { accent = it }
        Text("住家隱蔽範圍 ${radius.toInt()} 公尺", color = Paper)
        Text("分享路線時，這個半徑裡的點會被拿掉。點地圖設定住家。", color = Paper.copy(0.7f), fontSize = 13.sp)
        TrackMap(
            pin = if (homeLat != null && homeLng != null) homeLat!! to homeLng!! else null,
            onPick = { lat, lng -> homeLat = lat; homeLng = lng },
        )
        Slider(value = radius, onValueChange = { radius = it }, valueRange = 100f..3000f)
        Button(onClick = {
            scope.launch {
                app.api.patch("/api/me", JSONObject()
                    .put("name", name).put("bio", bio).put("accent", accent)
                    .put("homeLat", homeLat ?: JSONObject.NULL).put("homeLng", homeLng ?: JSONObject.NULL)
                    .put("homeRadiusM", radius.toInt()))
                message = "已儲存。"
            }
        }, colors = ButtonDefaults.buttonColors(containerColor = Sand, contentColor = Ink)) { Text("儲存") }
        if (message.isNotBlank()) Text(message, color = Paper)
        Text("統計", color = Mist, modifier = Modifier.clickable { nav.navigate("stats") })
        Text("排行榜", color = Mist, modifier = Modifier.clickable { nav.navigate("leaderboards") })
        Text("說明", color = Mist, modifier = Modifier.clickable { nav.navigate("help") })
        Text("安全", color = Mist, modifier = Modifier.clickable { nav.navigate("sos") })
        Text("成就", color = Mist, modifier = Modifier.clickable { nav.navigate("achievements") })
        Text("公告", color = Mist, modifier = Modifier.clickable { nav.navigate("announcements") })
        Text("隱私", color = Mist, modifier = Modifier.clickable { nav.navigate("privacy") })
        Text("使用條款", color = Mist, modifier = Modifier.clickable { nav.navigate("terms") })
        Text("登出", color = Sand, modifier = Modifier.clickable {
            scope.launch {
                app.api.post("/api/auth/logout")
                app.session.set(null)
                nav.navigate("login") { popUpTo(0) }
            }
        })
        Spacer(Modifier.height(12.dp))
        Text("刪除帳號：輸入「刪除」", color = Paper)
        Field(confirm, { confirm = it }, "刪除")
        Button(onClick = {
            scope.launch {
                app.api.delete("/api/me", JSONObject().put("confirm", confirm))
                app.session.set(null)
                nav.navigate("login") { popUpTo(0) }
            }
        }) { Text("刪除帳號") }
    }
}

@Composable
fun AchievementsScreen() {
    val app = LocalContext.current.tata()
    var data by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(Unit) { data = runCatching { app.api.get("/api/achievements") }.getOrNull() }
    Page {
        ScreenTitle("成就", "走過的路")
        val item = data ?: return@Page
        val stats = item.optJSONObject("stats")
        Text("累積 ${formatMeters(stats?.optDouble("distanceM") ?: 0.0)} · 爬升 ${(stats?.optDouble("elevationGainM") ?: 0.0).toInt()} 公尺", color = Paper.copy(0.75f))
        item.optJSONArray("achievements").objects().forEach { badge ->
            Spacer(Modifier.height(8.dp))
            BeamCard(active = badge.optBoolean("earned"), modifier = Modifier.fillMaxWidth()) {
                Text(badge.optString("title"), color = Paper)
                Text(badge.optString("detail"), color = Paper.copy(0.75f))
            }
        }
    }
}

@Composable
fun LeaderboardScreen() {
    val app = LocalContext.current.tata()
    var period by remember { mutableStateOf("week") }
    var metric by remember { mutableStateOf("distance") }
    var scopeName by remember { mutableStateOf("global") }
    var rows by remember { mutableStateOf(org.json.JSONArray()) }
    LaunchedEffect(period, metric, scopeName) {
        rows = runCatching {
            app.api.get("/api/leaderboards?period=$period&metric=$metric&scope=$scopeName").optJSONArray("rows")
        }.getOrNull() ?: org.json.JSONArray()
    }
    Page {
        ScreenTitle("排行榜", "乾淨紀錄")
        RowGap {
            Text(if (period == "week") "本週" else "改看本週", color = Mist, modifier = Modifier.clickable { period = "week" })
            Text(if (period == "month") "本月" else "本月", color = Mist, modifier = Modifier.clickable { period = "month" })
            Text(if (period == "all") "全部" else "全部時間", color = Mist, modifier = Modifier.clickable { period = "all" })
        }
        RowGap {
            Text("距離", color = if (metric == "distance") Sand else Paper, modifier = Modifier.clickable { metric = "distance" })
            Text("爬升", color = if (metric == "elevation") Sand else Paper, modifier = Modifier.clickable { metric = "elevation" })
            Text("步數", color = if (metric == "steps") Sand else Paper, modifier = Modifier.clickable { metric = "steps" })
            Text("次數", color = if (metric == "hikes") Sand else Paper, modifier = Modifier.clickable { metric = "hikes" })
        }
        RowGap {
            Text("所有人", color = if (scopeName == "global") Sand else Paper, modifier = Modifier.clickable { scopeName = "global" })
            Text("朋友", color = if (scopeName == "friends") Sand else Paper, modifier = Modifier.clickable { scopeName = "friends" })
        }
        rows.objects().forEach { row ->
            val user = row.optJSONObject("user")
            val value = when (metric) {
                "elevation" -> "${row.optDouble("elevation").toInt()} 公尺"
                "steps" -> "${row.optInt("steps")} 步"
                "hikes" -> "${row.optInt("hikes")} 筆"
                else -> formatMeters(row.optDouble("distance"))
            }
            Text("${row.optInt("rank")}. ${user?.optString("name")} · $value", color = if (row.optBoolean("mine")) Sand else Paper)
        }
        if (rows.length() == 0) Text("這個榜還沒有合格的紀錄。", color = Paper.copy(0.7f))
    }
}

@Composable
fun AnnouncementsScreen() {
    val app = LocalContext.current.tata()
    var items by remember { mutableStateOf(JSONArray()) }
    var admin by remember { mutableStateOf(false) }
    var title by remember { mutableStateOf("") }
    var body by remember { mutableStateOf("") }
    var reports by remember { mutableStateOf(JSONArray()) }
    val scope = rememberScope()
    suspend fun load() {
        val res = app.api.get("/api/announcements")
        items = res.optJSONArray("announcements") ?: JSONArray()
        admin = res.optBoolean("admin")
        if (admin) reports = app.api.get("/api/admin/reports").optJSONArray("reports") ?: JSONArray()
    }
    LaunchedEffect(Unit) { runCatching { load() } }
    Page {
        ScreenTitle("公告", "踏踏")
        if (admin) {
            Field(title, { title = it }, "標題")
            Field(body, { body = it }, "公告內容", 4)
            Button(onClick = {
                scope.launch {
                    app.api.post("/api/announcements", JSONObject().put("title", title).put("body", body).put("pinned", true))
                    title = ""; body = ""; load()
                }
            }, colors = ButtonDefaults.buttonColors(containerColor = Sand, contentColor = Ink)) { Text("發布公告") }
        }
        items.objects().forEach { ann ->
            Spacer(Modifier.height(8.dp))
            Glass(Modifier.fillMaxWidth().clickable { scope.launch { app.api.post("/api/announcements/${ann.getString("id")}/read"); load() } }) {
                Text(ann.optString("title"), color = Paper)
                Text(ann.optString("body"), color = Paper.copy(0.85f))
                Text(if (ann.optBoolean("read")) "已讀" else "未讀", color = Mist, fontSize = 12.sp)
            }
        }
        if (admin) {
            Text("檢舉", color = Paper)
            reports.objects().forEach { report ->
                Text("${report.optString("reporterName")} · ${report.optString("reason")}", color = Paper.copy(0.8f))
            }
        }
    }
}

@Composable
fun LegalScreen(title: String, body: String) {
    Page {
        ScreenTitle("踏踏", title)
        Text(body, color = Paper.copy(0.9f))
    }
}

const val HELP = "發文時，踏踏會從文字或照片裡的拍攝位置找出地點，再看你自己的紀錄有沒有在大約 500 公尺內經過。紀錄要夠長，而且不能有模擬定位、不合理的速度或被改過的時間。如果還不能標成實地，可以勾「單純發布風景」。那則貼文只做基本內容檢查，會標成風景，不代表你去過那裡。紀錄預設只有你看得到。分享連結會拿掉住家半徑裡的點。排行榜只算通過檢查的紀錄。要看動態、山岳和自己的路線，都要先用 Google 登入。"

const val SOS = "緊急報案打 112。救護打 119。手機沒有訊號時，先移到開闊處再試。把進行中的紀錄分享給信任的朋友。連結會更新路線，住家附近的點不會露出去。"

const val PRIVACY = "帳號只透過 Google 登入建立。我們保存你的名字、信箱、大頭貼網址，以及你自己填的簡介。\n\n爬山紀錄預設只有你看得到。你主動打開分享連結時，受信任的朋友才看得到那一條路線。若你設定了住家位置，分享出去的軌跡會拿掉住家半徑內的點。住家座標不會出現在個人頁或動態裡。\n\n照片會在你的裝置上先讀取拍攝座標與時間，接著重新壓縮並去掉 EXIF，再上傳。影片一律不接受。貼文裡不會附上照片的原始座標。\n\n「實地」徽章只用你自己的紀錄來判斷有沒有經過那個地點。模擬定位、不合理的速度或時間會讓這筆紀錄不能用來領徽章。\n\n找山友只會顯示「近期在這個山域有紀錄」，不會提供即時位置。\n\n你可以在設定裡刪除帳號。刪除後，紀錄、貼文、照片與登入階段會一併移除。"

const val TERMS = "踏踏是給爬山的人留下自己的路線，並在真的去過的時候才標成實地。請不要用模擬定位或改過的時間假裝你在現場。\n\n你發布的文字與照片要是你願意被追蹤者看到的內容。不接受影片。洗版、大量連結、騷擾或明顯不實的位置可以被檢舉。\n\n「單純發布風景」表示你選擇不做實地驗證。那則貼文會標成風景，不代表你去過那個地方。\n\n揪團是邀約，不是即時定位。地圖使用 OpenStreetMap 與 OpenFreeMap。山岳座標來自頁面上標示的公開來源，那些座標是一個點，不是整座園區。"
