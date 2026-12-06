package cc.huhm.tata.ui

import android.graphics.BitmapFactory
import android.os.Build
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.IndicationNodeFactory
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.ui.node.DelegatableNode
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LocalRippleConfiguration
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Locale
import coil.compose.AsyncImage
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState

val Mist = Color(0xFFA5BDC9)
val Sand = Color(0xFFE6D5BB)
val Earth = Color(0xFF6E6258)
val Paper = Color(0xFFFAF6EB)
val Ink = Color(0xFF1C1916)

val LocalHaze = staticCompositionLocalOf<HazeState> { error("haze") }

private object QuietIndication : IndicationNodeFactory {
    override fun create(interactionSource: InteractionSource): DelegatableNode = object : Modifier.Node() {}
    override fun equals(other: Any?) = other === this
    override fun hashCode() = 0
}

private val GlassShape = RoundedCornerShape(22.dp)
private val NavShape = RoundedCornerShape(28.dp)

fun accentColor(name: String): Color = when (name) {
    "sand" -> Sand
    "earth" -> Color(0xFFC4B2A4)
    "paper" -> Paper
    else -> Mist
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TataTheme(content: @Composable () -> Unit) {
    CompositionLocalProvider(
        LocalRippleConfiguration provides null,
        LocalIndication provides QuietIndication,
    ) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Mist,
            secondary = Sand,
            background = Ink,
            surface = Earth,
            onPrimary = Ink,
            onBackground = Paper,
            onSurface = Paper,
        ),
        content = content,
    )
    }
}

@Composable
fun TataBackdrop(content: @Composable BoxScope.() -> Unit) {
    val haze = rememberHazeState()
    val context = LocalContext.current
    val bitmap = remember {
        context.assets.open("bg/ridge-dawn.jpg").use { BitmapFactory.decodeStream(it) }
    }
    CompositionLocalProvider(LocalHaze provides haze) {
        Box(Modifier.fillMaxSize()) {
            Image(
                bitmap = bitmap.asImageBitmap(),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize().hazeSource(state = haze),
            )
            Box(
                Modifier.fillMaxSize().background(
                    Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.18f), Color.Black.copy(alpha = 0.62f))),
                ),
            )
            content()
        }
    }
}

@Composable
fun Modifier.glassCard(): Modifier {
    val haze = LocalHaze.current
    return this
        .clip(GlassShape)
        .hazeEffect(
            state = haze,
            style = HazeStyle(
                backgroundColor = Ink.copy(alpha = 0.46f),
                tints = listOf(HazeTint(Ink.copy(alpha = 0.35f))),
                blurRadius = 22.dp,
                noiseFactor = 0.08f,
                fallbackTint = HazeTint(Color(0xFF303030).copy(alpha = 0.78f)),
            ),
        )
        .border(1.dp, Color.White.copy(alpha = 0.28f), GlassShape)
        .drawBehind {
            drawLine(Color.White.copy(alpha = 0.35f), Offset(20f, 1f), Offset(size.width - 20f, 1f), 1.dp.toPx())
        }
}

@Composable
fun Modifier.navGlass(): Modifier {
    val haze = LocalHaze.current
    return this
        .clip(NavShape)
        .hazeEffect(
            state = haze,
            style = HazeStyle(
                backgroundColor = Color(0xFF303030).copy(alpha = 0.55f),
                tints = listOf(HazeTint(Color.Black.copy(alpha = 0.28f))),
                blurRadius = 22.dp,
                noiseFactor = 0.05f,
                fallbackTint = HazeTint(Color(0xFF2A2A2A).copy(alpha = 0.82f)),
            ),
        )
        .border(1.dp, Color.White.copy(alpha = 0.22f), NavShape)
        .drawBehind {
            drawLine(Color.White.copy(alpha = 0.35f), Offset(28f, 1.5f), Offset(size.width - 28f, 1.5f), 1.dp.toPx())
        }
}

@Composable
fun Glass(modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) {
    Box(modifier.glassCard().padding(16.dp), content = content)
}

@Composable
fun BeamCard(active: Boolean, modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) {
    Box(modifier) {
        Glass(Modifier.fillMaxWidth(), content)
        if (active) {
            val angle by rememberInfiniteTransition(label = "beam").animateFloat(
                0f,
                360f,
                infiniteRepeatable(tween(3600, easing = LinearEasing)),
                label = "angle",
            )
            Canvas(Modifier.matchParentSize()) {
                val path = Path().apply {
                    addRoundRect(
                        androidx.compose.ui.geometry.RoundRect(
                            Rect(1.5.dp.toPx(), 1.5.dp.toPx(), size.width - 1.5.dp.toPx(), size.height - 1.5.dp.toPx()),
                            CornerRadius(22.dp.toPx(), 22.dp.toPx()),
                        ),
                    )
                }
                val measure = PathMeasure().apply { setPath(path, false) }
                val length = measure.length
                if (length <= 0f) return@Canvas
                val start = (angle / 360f) * length
                val span = length * 0.18f
                val segment = Path()
                measure.getSegment(start, (start + span).coerceAtMost(length), segment, true)
                if (start + span > length) measure.getSegment(0f, start + span - length, segment, true)
                drawPath(segment, Mist, style = Stroke(width = 2.5.dp.toPx(), cap = StrokeCap.Round))
            }
        }
    }
}

@Composable
fun BlurPhoto(url: String, modifier: Modifier = Modifier) {
    var ready by remember(url) { mutableStateOf(false) }
    val blur by animateFloatAsState(if (ready) 0f else 18f, tween(800), label = "blur")
    val alpha by animateFloatAsState(if (ready) 1f else 0.15f, tween(800), label = "alpha")
    AsyncImage(
        model = url,
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = modifier.clip(RoundedCornerShape(16.dp)).graphicsLayer {
            this.alpha = alpha
            if (Build.VERSION.SDK_INT >= 31 && blur > 0.8f) {
                renderEffect = android.graphics.RenderEffect.createBlurEffect(blur, blur, android.graphics.Shader.TileMode.CLAMP).asComposeRenderEffect()
            }
        },
        onSuccess = { ready = true },
    )
}

@Composable
fun Swatches(value: String, onChange: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val colors = listOf("mist" to Mist, "sand" to Sand, "earth" to Earth, "paper" to Paper)
    Column {
        Text("色調", color = Paper, modifier = Modifier.clickable { open = !open }.padding(vertical = 8.dp))
        AnimatedVisibility(
            visible = open,
            enter = expandVertically(spring(dampingRatio = 0.62f, stiffness = 380f)) + fadeIn(),
            exit = shrinkVertically(spring(dampingRatio = 0.8f, stiffness = 420f)) + fadeOut(),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(top = 8.dp)) {
                colors.forEach { (id, color) ->
                    Box(
                        Modifier
                            .size(42.dp)
                            .clip(CircleShape)
                            .background(color)
                            .border(if (value == id) 2.dp else 1.dp, if (value == id) Paper else Color.White.copy(0.5f), CircleShape)
                            .clickable { onChange(id) },
                    )
                }
            }
        }
    }
}

@Composable
fun ScreenTitle(kicker: String, title: String) {
    Text(kicker, color = Mist, fontSize = 12.sp, letterSpacing = 2.sp)
    Spacer(Modifier.height(4.dp))
    Text(title, color = Paper, fontFamily = FontFamily.Serif, fontSize = 30.sp)
    Spacer(Modifier.height(12.dp))
}

@Composable
fun RowGap(content: @Composable () -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) { content() }
}

fun formatMeters(meters: Double): String {
    if (meters < 1000) return "${meters.toInt()} 公尺"
    return String.format(Locale.TAIWAN, "%.2f 公里", meters / 1000.0)
}

@Composable
fun Field(value: String, onChange: (String) -> Unit, placeholder: String, lines: Int = 1) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        placeholder = { Text(placeholder, color = Paper.copy(alpha = 0.55f)) },
        modifier = Modifier.fillMaxWidth(),
        minLines = lines,
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = Paper,
            unfocusedTextColor = Paper,
            focusedBorderColor = Mist,
            unfocusedBorderColor = Color.White.copy(alpha = 0.28f),
            cursorColor = Sand,
        ),
    )
}

fun formatDuration(ms: Long): String {
    val total = (ms / 1000).coerceAtLeast(0)
    val h = total / 3600
    val m = (total % 3600) / 60
    val s = total % 60
    return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%d:%02d".format(m, s)
}
