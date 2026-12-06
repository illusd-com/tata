package cc.huhm.tata.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class ApiException(val status: Int, message: String, val reasons: List<String> = emptyList()) : Exception(message)

class Api(private val base: String, private val token: () -> String?) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(40, TimeUnit.SECONDS)
        .build()

    suspend fun get(path: String) = call("GET", path, null)
    suspend fun post(path: String, body: JSONObject = JSONObject()) = call("POST", path, body)
    suspend fun patch(path: String, body: JSONObject) = call("PATCH", path, body)
    suspend fun delete(path: String, body: JSONObject? = null) = call("DELETE", path, body)

    suspend fun upload(bytes: ByteArray, lat: Double?, lng: Double?, takenAt: String?): JSONObject = withContext(Dispatchers.IO) {
        val multipart = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("file", "photo.jpg", bytes.toRequestBody("image/jpeg".toMediaType()))
        if (lat != null && lng != null) {
            multipart.addFormDataPart("lat", lat.toString())
            multipart.addFormDataPart("lng", lng.toString())
        }
        if (takenAt != null) multipart.addFormDataPart("takenAt", takenAt)
        val request = Request.Builder().url(base + "/api/media").post(multipart.build()).apply {
            token()?.let { header("Authorization", "Bearer $it") }
        }.build()
        execute(request)
    }

    private suspend fun call(method: String, path: String, body: JSONObject?): JSONObject = withContext(Dispatchers.IO) {
        val builder = Request.Builder().url(base + path)
        token()?.let { builder.header("Authorization", "Bearer $it") }
        val payload = body?.toString()?.toRequestBody("application/json".toMediaType())
        when (method) {
            "GET" -> builder.get()
            "POST" -> builder.post(payload ?: "{}".toRequestBody("application/json".toMediaType()))
            "PATCH" -> builder.patch(payload ?: "{}".toRequestBody("application/json".toMediaType()))
            "DELETE" -> if (payload == null) builder.delete() else builder.delete(payload)
        }
        execute(builder.build())
    }

    private fun execute(request: Request): JSONObject {
        http.newCall(request).execute().use { response ->
            val text = response.body?.string().orEmpty()
            val json = if (text.startsWith("{")) JSONObject(text) else JSONObject()
            if (!response.isSuccessful || (json.has("ok") && !json.optBoolean("ok"))) {
                val reasons = json.optJSONArray("reasons").toStrings()
                val message = json.optString("error").ifBlank { "請求失敗（${response.code}）" }
                throw ApiException(response.code, message, reasons)
            }
            if (!response.isSuccessful) throw ApiException(response.code, "請求失敗（${response.code}）")
            return json
        }
    }
}

fun JSONArray?.toStrings(): List<String> {
    if (this == null) return emptyList()
    return buildList {
        for (i in 0 until length()) add(optString(i))
    }
}

fun JSONArray.objects(): List<JSONObject> = buildList {
    for (i in 0 until length()) optJSONObject(i)?.let { add(it) }
}
