package cc.huhm.tata.ui

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.navigation.NavHostController
import cc.huhm.tata.BuildConfig
import cc.huhm.tata.data.ApiException
import cc.huhm.tata.data.objects
import cc.huhm.tata.data.preparePhoto
import cc.huhm.tata.data.toStrings
import cc.huhm.tata.tata
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@Composable
fun LoginScreen(nav: NavHostController) {
    val context = LocalContext.current
    val app = context.tata()
    var message by remember { mutableStateOf("") }
    val scope = rememberScope()
    Page {
        ScreenTitle("踏踏", "用 Google 登入")
        Text("第一次登入就會建立帳號。", color = Paper.copy(0.75f))
        Spacer(Modifier.height(12.dp))
        if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isBlank()) {
            Text("這個安裝包還沒有設定 Google 登入。請在 gradle.properties 填入 GOOGLE_WEB_CLIENT_ID（網頁用戶端 ID，可公開），然後重新編譯。", color = Sand)
        }
        Button(onClick = {
            if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isBlank()) return@Button
            scope.launch {
                try {
                    val option = GetGoogleIdOption.Builder()
                        .setFilterByAuthorizedAccounts(false)
                        .setServerClientId(BuildConfig.GOOGLE_WEB_CLIENT_ID)
                        .setAutoSelectEnabled(false)
                        .build()
                    val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
                    val result = CredentialManager.create(context).getCredential(context, request)
                    val credential = result.credential
                    val idToken = if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                        GoogleIdTokenCredential.createFrom(credential.data).idToken
                    } else error("沒有取得 Google 憑證")
                    val res = app.api.post("/api/auth/google", JSONObject().put("idToken", idToken))
                    app.session.set(res.getString("token"))
                    nav.navigate("feed") { popUpTo("login") { inclusive = true } }
                } catch (err: Exception) {
                    message = err.message ?: "登入失敗"
                }
            }
        }, colors = ButtonDefaults.buttonColors(containerColor = Sand, contentColor = Ink)) { Text("繼續使用 Google") }
        if (message.isNotBlank()) Text(message, color = Sand)
        Spacer(Modifier.height(16.dp))
        Text("隱私", color = Mist, modifier = Modifier.clickable { nav.navigate("privacy") }.padding(vertical = 8.dp))
        Text("使用條款", color = Mist, modifier = Modifier.clickable { nav.navigate("terms") })
    }
}

@Composable
fun FeedScreen(nav: NavHostController) {
    val app = LocalContext.current.tata()
    var tab by remember { mutableStateOf("all") }
    var posts by remember { mutableStateOf(JSONArray()) }
    var anns by remember { mutableStateOf(JSONArray()) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(tab) {
        try {
            val res = app.api.get("/api/feed?tab=$tab")
            posts = res.optJSONArray("posts") ?: JSONArray()
            anns = res.optJSONArray("announcements") ?: JSONArray()
            error = ""
        } catch (err: Exception) {
            showError(app, err, { error = it })
        }
    }
    Page {
        ScreenTitle("動態", if (tab == "following") "追蹤" else "為你")
        RowGap {
            Text(if (tab == "all") "全部" else "看全部", color = Mist, modifier = Modifier.clickable { tab = "all" })
            Text(if (tab == "following") "追蹤中" else "追蹤中", color = Mist, modifier = Modifier.clickable { tab = "following" })
            Text("公告", color = Mist, modifier = Modifier.clickable { nav.navigate("announcements") })
            Text("發布", color = Sand, modifier = Modifier.clickable { nav.navigate("compose") })
        }
        if (error.isNotBlank()) Text(error, color = Sand)
        anns.objects().forEach { ann ->
            Glass(Modifier.fillMaxWidth().clickable { nav.navigate("announcements") }) {
                Text("公告", color = Mist, fontSize = 12.sp)
                Text(ann.optString("title"), color = Paper)
            }
            Spacer(Modifier.height(8.dp))
        }
        posts.objects().forEach { post ->
            PostCard(post, nav)
            Spacer(Modifier.height(10.dp))
        }
        Text("搜尋", color = Mist, modifier = Modifier.clickable { nav.navigate("search") })
        Text("通知", color = Mist, modifier = Modifier.clickable { nav.navigate("notifications") })
    }
}

@Composable
fun PostCard(post: JSONObject, nav: NavHostController) {
    val shown = post.optJSONObject("repostOf") ?: post
    val app = LocalContext.current.tata()
    var current by remember(post.toString()) { mutableStateOf(shown) }
    var reporting by remember { mutableStateOf(false) }
    val scope = rememberScope()
    Glass(Modifier.fillMaxWidth()) {
        if (post.optJSONObject("repostOf") != null) Text("${post.optJSONObject("author")?.optString("name")} 轉發了", color = Paper.copy(0.7f), fontSize = 12.sp)
        Text(current.optJSONObject("author")?.optString("name") ?: "山友", color = Paper, modifier = Modifier.clickable {
            nav.navigate("user/${current.optJSONObject("author")?.optString("id")}")
        })
        RowGap {
            if (current.optBoolean("verified")) Text("實地", color = Ink, modifier = Modifier)
            if (current.optBoolean("sceneryOnly")) Text("風景", color = Sand, fontSize = 12.sp)
            if (current.optBoolean("groupHike")) Text("揪團", color = Mist, fontSize = 12.sp)
        }
        if (current.optString("body").isNotBlank()) Text(current.optString("body"), color = Paper)
        val place = current.optJSONObject("place")
        if (place != null) Text(place.optString("name"), color = Mist, modifier = Modifier.clickable { nav.navigate("mountain/${place.optString("id")}") })
        val photos = current.optJSONArray("photos").objects()
        photos.forEach { photo ->
            BlurPhoto(photo.optString("url"), Modifier.fillMaxWidth().height(180.dp))
            Spacer(Modifier.height(6.dp))
        }
        RowGap {
            Text(if (current.optBoolean("liked")) "已喜歡" else "喜歡", color = Sand, modifier = Modifier.clickable {
                scope.launch {
                    val method = if (current.optBoolean("liked")) "DELETE" else "POST"
                    val res = if (method == "DELETE") app.api.delete("/api/posts/${current.getString("id")}/like") else app.api.post("/api/posts/${current.getString("id")}/like")
                    current = res.getJSONObject("post")
                }
            })
            Text("回覆", color = Paper, modifier = Modifier.clickable { nav.navigate("post/${current.getString("id")}") })
            Text(if (current.optBoolean("reposted")) "已轉發" else "轉發", color = Paper, modifier = Modifier.clickable {
                scope.launch { app.api.post("/api/posts/${current.getString("id")}/repost") }
            })
            Text("檢舉", color = Paper.copy(0.7f), modifier = Modifier.clickable { reporting = true })
        }
        if (reporting) {
            AlertDialog(
                onDismissRequest = { reporting = false },
                title = { Text("檢舉") },
                text = { Text("會把這則貼文送給管理員。") },
                confirmButton = {
                    TextButton(onClick = {
                        scope.launch {
                            app.api.post(
                                "/api/reports",
                                JSONObject().put("targetType", "post").put("targetId", current.getString("id")).put("reason", "不實或騷擾"),
                            )
                            reporting = false
                        }
                    }) { Text("送出") }
                },
                dismissButton = { TextButton(onClick = { reporting = false }) { Text("取消") } },
            )
        }
    }
}

@Composable
fun PostScreen(nav: NavHostController, id: String) {
    val app = LocalContext.current.tata()
    var post by remember { mutableStateOf<JSONObject?>(null) }
    var replies by remember { mutableStateOf(JSONArray()) }
    var text by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    val scope = rememberScope()
    suspend fun load() {
        val res = app.api.get("/api/posts/$id")
        post = res.getJSONObject("post")
        replies = res.optJSONArray("replies") ?: JSONArray()
    }
    LaunchedEffect(id) {
        try { load() } catch (err: Exception) { showError(app, err) { error = it } }
    }
    Page {
        if (error.isNotBlank()) Text(error, color = Sand)
        post?.let { PostCard(it, nav) }
        replies.objects().forEach { reply ->
            Spacer(Modifier.height(8.dp))
            PostCard(reply, nav)
        }
        Spacer(Modifier.height(8.dp))
        Field(text, { text = it }, "回覆", 3)
        Button(onClick = {
            scope.launch {
                try {
                    app.api.post("/api/posts/$id/replies", JSONObject().put("body", text))
                    text = ""
                    load()
                } catch (err: Exception) { error = err.message ?: "回覆失敗" }
            }
        }, colors = ButtonDefaults.buttonColors(containerColor = Sand, contentColor = Ink)) { Text("送出回覆") }
    }
}

@Composable
fun ComposeScreen(nav: NavHostController, placeId: String, hikeId: String, groupDefault: Boolean) {
    val context = LocalContext.current
    val app = context.tata()
    var text by remember { mutableStateOf("") }
    var media by remember { mutableStateOf(listOf<JSONObject>()) }
    var group by remember { mutableStateOf(groupDefault) }
    var scenery by remember { mutableStateOf(false) }
    var whenText by remember { mutableStateOf("") }
    var verify by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf("") }
    val scope = rememberScope()
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(10)) { uris ->
        scope.launch {
            val next = media.toMutableList()
            for (uri in uris) {
                if (next.size >= 10) break
                try {
                    val prepared = preparePhoto(context, uri)
                    val uploaded = app.api.upload(prepared.jpeg, prepared.lat, prepared.lng, prepared.takenAt).getJSONObject("media")
                    next += uploaded
                } catch (err: Exception) { error = err.message ?: "照片上傳失敗" }
            }
            media = next
        }
    }
    LaunchedEffect(text, media) {
        delay(400)
        try {
            verify = app.api.post("/api/verify", JSONObject().put("body", text).put("mediaIds", JSONArray(media.map { it.getString("id") })).put("placeId", placeId.ifBlank { JSONObject.NULL }))
        } catch (_: Exception) { }
    }
    Page {
        ScreenTitle("發布", if (group) "揪團" else "說你去過")
        Field(text, { text = it }, "你走到了哪裡？", 4)
        Spacer(Modifier.height(8.dp))
        Button(onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) { Text("加照片") }
        media.forEach { item -> BlurPhoto(item.optString("url"), Modifier.fillMaxWidth().height(140.dp)) }
        RowGap {
            Checkbox(group, { group = it })
            Text("這是揪團", color = Paper)
        }
        if (group) Field(whenText, { whenText = it }, "時間，例如 2026-12-20T01:00:00Z")
        verify?.let { result ->
            if (result.optBoolean("verified")) Text("可以標成實地 ${result.optJSONObject("place")?.optString("name") ?: ""}", color = Sand)
            else {
                Text("還沒能標成實地。", color = Paper)
                result.optJSONArray("reasons").toStrings().forEach { Text(it, color = Paper.copy(0.8f), fontSize = 13.sp) }
            }
        }
        RowGap {
            Checkbox(scenery, { scenery = it })
            Text("單純發布風景", color = Paper)
        }
        Text("勾選後只做基本內容檢查，不會有實地徽章。", color = Paper.copy(0.65f), fontSize = 12.sp)
        if (error.isNotBlank()) Text(error, color = Sand)
        Button(onClick = {
            scope.launch {
                try {
                    val body = JSONObject()
                        .put("body", text)
                        .put("mediaIds", JSONArray(media.map { it.getString("id") }))
                        .put("placeId", placeId.ifBlank { JSONObject.NULL })
                        .put("hikeId", hikeId.ifBlank { JSONObject.NULL })
                        .put("sceneryOnly", scenery)
                        .put("groupHike", group)
                        .put("groupPlaceId", placeId.ifBlank { JSONObject.NULL })
                        .put("groupWhen", whenText.ifBlank { JSONObject.NULL })
                    val res = app.api.post("/api/posts", body)
                    nav.navigate("post/${res.getJSONObject("post").getString("id")}")
                } catch (err: Exception) {
                    val reasons = if (err is ApiException) err.reasons.joinToString("") else ""
                    error = (err.message ?: "發布失敗") + reasons
                }
            }
        }, colors = ButtonDefaults.buttonColors(containerColor = Sand, contentColor = Ink)) { Text("發布") }
    }
}

@Composable
fun SearchScreen(nav: NavHostController) {
    val app = LocalContext.current.tata()
    var q by remember { mutableStateOf("") }
    var places by remember { mutableStateOf(JSONArray()) }
    var users by remember { mutableStateOf(JSONArray()) }
    var posts by remember { mutableStateOf(JSONArray()) }
    LaunchedEffect(q) {
        if (q.isBlank()) return@LaunchedEffect
        delay(250)
        val res = app.api.get("/api/search?q=" + java.net.URLEncoder.encode(q, "UTF-8"))
        places = res.optJSONArray("places") ?: JSONArray()
        users = res.optJSONArray("users") ?: JSONArray()
        posts = res.optJSONArray("posts") ?: JSONArray()
    }
    Page {
        ScreenTitle("搜尋", "山、人、貼文")
        Field(q, { q = it }, "搜尋")
        places.objects().forEach { place ->
            Text(place.optString("name"), color = Paper, modifier = Modifier.clickable { nav.navigate("mountain/${place.getString("id")}") }.padding(vertical = 6.dp))
        }
        users.objects().forEach { user ->
            Text(user.optString("name"), color = Mist, modifier = Modifier.clickable { nav.navigate("user/${user.getString("id")}") }.padding(vertical = 6.dp))
        }
        posts.objects().forEach { PostCard(it, nav) }
    }
}

@Composable
fun NotificationsScreen() {
    val app = LocalContext.current.tata()
    var items by remember { mutableStateOf(JSONArray()) }
    LaunchedEffect(Unit) {
        try {
            items = app.api.get("/api/notifications").optJSONArray("notifications") ?: JSONArray()
            app.api.post("/api/notifications/read", JSONObject())
        } catch (_: Exception) {}
    }
    Page {
        ScreenTitle("通知", "最近")
        if (items.length() == 0) Text("還沒有通知。", color = Paper.copy(0.7f))
        items.objects().forEach { item ->
            Text(item.optString("body"), color = Paper, modifier = Modifier.padding(vertical = 8.dp))
        }
    }
}

@Composable
fun ProfileScreen(nav: NavHostController, id: String) {
    val app = LocalContext.current.tata()
    var data by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf("") }
    val scope = rememberScope()
    suspend fun load() { data = app.api.get("/api/users/$id") }
    LaunchedEffect(id) { try { load() } catch (err: Exception) { error = err.message ?: "讀不到這個人" } }
    Page {
        if (error.isNotBlank()) Text(error, color = Sand)
        val item = data ?: return@Page
        val user = item.getJSONObject("user")
        ScreenTitle(if (item.optBoolean("friends")) "朋友" else "山友", user.optString("name"))
        Text(user.optString("bio").ifBlank { "這個人還沒寫簡介。" }, color = Paper.copy(0.75f))
        val counts = item.optJSONObject("counts")
        Text("${counts?.optInt("following")} 追蹤 · ${counts?.optInt("followers")} 粉絲 · ${counts?.optInt("friends")} 朋友", color = Paper.copy(0.7f))
        if (!item.optBoolean("self")) {
            RowGap {
                Button(onClick = { scope.launch { app.api.postOrDelete(item.optBoolean("following"), "/api/users/${user.getString("id")}/follow"); load() } }) {
                    Text(if (item.optBoolean("following")) "取消追蹤" else "追蹤")
                }
                Button(onClick = { scope.launch { app.api.postOrDelete(item.optBoolean("blocked"), "/api/users/${user.getString("id")}/block"); load() } }) {
                    Text(if (item.optBoolean("blocked")) "解除封鎖" else "封鎖")
                }
            }
        }
        if (item.optBoolean("blocked")) Text("你已封鎖這個人。", color = Sand)
        else item.optJSONArray("posts").objects().forEach { PostCard(it, nav); Spacer(Modifier.height(8.dp)) }
    }
}

private suspend fun cc.huhm.tata.data.Api.postOrDelete(on: Boolean, path: String) {
    if (on) delete(path) else post(path)
}

private fun Modifier.padding(vertical: androidx.compose.ui.unit.Dp) = this.then(Modifier)
    .let { it }
