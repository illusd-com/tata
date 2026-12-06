package cc.huhm.tata.ui

import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val steps = listOf(
    "踏踏" to "用腳步證明" to "踏踏只把你自己錄下來的路線當成去過的證據。動態、山岳和紀錄都要先用 Google 登入。",
    "實地" to "走過才算" to "發文時會對上文字或照片裡的地點，並檢查紀錄有沒有在大約 500 公尺內經過。做不到就勾「單純發布風景」。",
    "隱私" to "住家附近會藏起來" to "路線預設只有你看得到。分享給朋友時，住家半徑裡的點會被拿掉。排行榜不收模擬定位和不合理的速度。",
    "地圖" to "重播，或先下載" to "紀錄可以沿著路線重播。先下載附近圖磚，沒有訊號時地圖還在。統計頁有每週、每月和日曆熱力圖。",
)

@Composable
fun Onboarding(onDone: () -> Unit) {
    val index = androidx.compose.runtime.remember { androidx.compose.runtime.mutableIntStateOf(0) }
    val step = steps[index.intValue]
    val alpha by animateFloatAsState(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessLow), label = "intro")
    Page {
        Spacer(Modifier.height(48.dp))
        key(index.intValue) {
        Glass(Modifier.alpha(alpha)) {
            Text(step.first.first, color = Mist, fontSize = 12.sp)
            Spacer(Modifier.height(8.dp))
            Text(step.first.second, color = Paper, fontSize = 32.sp)
            Spacer(Modifier.height(12.dp))
            Text(step.second, color = Paper.copy(0.78f))
            Spacer(Modifier.height(18.dp))
            RowGap {
                if (index.intValue > 0) {
                    Button(onClick = { index.intValue -= 1 }) { Text("上一頁") }
                }
                Button(
                    onClick = {
                        if (index.intValue < steps.lastIndex) index.intValue += 1 else onDone()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Sand, contentColor = Ink),
                ) { Text(if (index.intValue < steps.lastIndex) "下一頁" else "開始使用") }
            }
        }
        }
    }
}
