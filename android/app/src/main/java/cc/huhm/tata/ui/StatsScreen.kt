package cc.huhm.tata.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import cc.huhm.tata.data.objects
import cc.huhm.tata.tata
import org.json.JSONArray
import org.json.JSONObject

@Composable
fun StatsScreen() {
    val app = LocalContext.current.tata()
    var payload by remember { mutableStateOf<JSONObject?>(null) }
    var span by remember { mutableStateOf("weeks") }
    var metric by remember { mutableStateOf("distance") }
    LaunchedEffect(Unit) {
        payload = runCatching { app.api.get("/api/stats") }.getOrNull()
    }
    val series = payload?.optJSONArray(span) ?: JSONArray()
    Page {
        ScreenTitle("統計", "你走過的節奏")
        RowGap {
            Text("每週", color = if (span == "weeks") Sand else Paper, modifier = Modifier.clickable { span = "weeks" })
            Text("每月", color = if (span == "months") Sand else Paper, modifier = Modifier.clickable { span = "months" })
        }
        RowGap {
            Text("距離", color = if (metric == "distance") Sand else Paper, modifier = Modifier.clickable { metric = "distance" })
            Text("爬升", color = if (metric == "elevation") Sand else Paper, modifier = Modifier.clickable { metric = "elevation" })
            Text("步數", color = if (metric == "steps") Sand else Paper, modifier = Modifier.clickable { metric = "steps" })
        }
        Glass(Modifier.fillMaxWidth()) {
            if (series.length() == 0) {
                Text("完成幾筆乾淨紀錄之後，這裡會長出柱狀圖。", color = Paper.copy(0.75f))
            } else {
                Bars(series.objects(), metric)
            }
        }
        Text("日曆", color = Paper)
        Text("最近的日子。顏色越深，那天走得越遠。", color = Paper.copy(0.65f))
        Heat(payload?.optJSONArray("days") ?: JSONArray())
    }
}

@Composable
private fun Bars(rows: List<JSONObject>, metric: String) {
    val max = rows.maxOf { it.optDouble(metric) }.coerceAtLeast(1.0)
    Canvas(Modifier.fillMaxWidth().height(160.dp)) {
        val gap = 8.dp.toPx()
        val width = (size.width - gap * (rows.size - 1)) / rows.size.coerceAtLeast(1)
        rows.forEachIndexed { index, row ->
            val ratio = (row.optDouble(metric) / max).toFloat().coerceIn(0.05f, 1f)
            val h = size.height * ratio
            drawRoundRect(
                color = Sand,
                topLeft = Offset(index * (width + gap), size.height - h),
                size = Size(width, h),
                cornerRadius = CornerRadius(12f, 12f),
            )
        }
    }
}

@Composable
private fun Heat(days: JSONArray) {
    val cells = days.objects().takeLast(16 * 7)
    val hottest = cells.maxOfOrNull { it.optDouble("distance") }?.coerceAtLeast(1.0) ?: 1.0
    androidx.compose.foundation.layout.Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        cells.chunked(7).forEach { week ->
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                week.forEach { day ->
                    val alpha = if (day.optDouble("distance") <= 0) 0.08f else (0.18f + 0.82f * (day.optDouble("distance") / hottest)).toFloat()
                    Box(Modifier.size(14.dp).background(Mist.copy(alpha = alpha), RoundedCornerShape(3.dp)))
                }
            }
        }
    }
}
