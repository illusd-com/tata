package cc.huhm.tata.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import java.io.ByteArrayOutputStream
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import kotlin.math.max
import kotlin.math.min

data class PreparedPhoto(val jpeg: ByteArray, val lat: Double?, val lng: Double?, val takenAt: String?)

fun preparePhoto(context: Context, uri: Uri): PreparedPhoto {
    val resolver = context.contentResolver
    val type = resolver.getType(uri).orEmpty()
    if (type.startsWith("video/")) error("踏踏只接受照片，不接受影片。")
    var lat: Double? = null
    var lng: Double? = null
    var taken: String? = null
    resolver.openInputStream(uri)?.use { stream ->
        val exif = ExifInterface(stream)
        val pair = exif.latLong
        if (pair != null) {
            lat = pair[0]
            lng = pair[1]
        }
        taken = exif.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL)?.let(::exifToIso)
    }
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (max(bounds.outWidth, bounds.outHeight) / sample > 1600) sample *= 2
    val bitmap = resolver.openInputStream(uri)?.use {
        BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
    } ?: error("讀不到這張照片。")
    val edge = max(bitmap.width, bitmap.height).toFloat()
    val scale = min(1f, 1600f / edge)
    val scaled = if (scale < 0.999f) {
        Bitmap.createScaledBitmap(bitmap, (bitmap.width * scale).toInt().coerceAtLeast(1), (bitmap.height * scale).toInt().coerceAtLeast(1), true)
    } else bitmap
    val bytes = ByteArrayOutputStream()
    scaled.compress(Bitmap.CompressFormat.JPEG, 82, bytes)
    if (scaled != bitmap) bitmap.recycle()
    scaled.recycle()
    return PreparedPhoto(bytes.toByteArray(), lat, lng, taken)
}

private fun exifToIso(raw: String): String? {
    val local = SimpleDateFormat("yyyy:MM:dd HH:mm:ss", Locale.US)
    local.timeZone = TimeZone.getTimeZone("Asia/Taipei")
    val date = local.parse(raw) ?: return null
    return date.toInstant().toString()
}
