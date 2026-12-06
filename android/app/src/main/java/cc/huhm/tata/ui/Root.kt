package cc.huhm.tata.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import android.view.HapticFeedbackConstants
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import cc.huhm.tata.data.ApiException
import cc.huhm.tata.tata
import kotlinx.coroutines.launch

@Composable
fun TataRoot(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val app = context.tata()
    val nav = rememberNavController()
    val token by app.session.token.collectAsState()
    val onboarded by app.session.onboarded.collectAsState()
    val scope = rememberScope()
    var ready by remember { mutableStateOf(false) }
    androidx.compose.runtime.LaunchedEffect(Unit) {
        app.session.load()
        ready = true
    }
    TataBackdrop {
        if (!ready) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("踏踏", color = Paper, fontFamily = FontFamily.Serif, fontSize = 52.sp)
            }
            return@TataBackdrop
        }
        if (!onboarded) {
            Onboarding { scope.launch { app.session.finishOnboarding() } }
            return@TataBackdrop
        }
        if (token == null) {
            NavHost(navController = nav, startDestination = "login", modifier = modifier) {
                composable("login") { LoginScreen(nav) }
                composable("privacy") { LegalScreen("隱私", PRIVACY) }
                composable("terms") { LegalScreen("使用條款", TERMS) }
            }
            return@TataBackdrop
        }
        NavHost(
            navController = nav,
            startDestination = "feed",
            modifier = modifier,
        ) {
            composable("feed") { FeedScreen(nav) }
            composable("record") { RecordScreen(nav) }
            composable("hikes") { HikeListScreen(nav) }
            composable("hike/{id}") { HikeDetailScreen(nav, it.arguments?.getString("id").orEmpty()) }
            composable("mountains") { MountainListScreen(nav) }
            composable("mountain/{id}") { MountainScreen(nav, it.arguments?.getString("id").orEmpty()) }
            composable("compose") { ComposeScreen(nav, "", "", false) }
            composable("compose/{placeId}/{group}") {
                ComposeScreen(nav, it.arguments?.getString("placeId").orEmpty(), "", it.arguments?.getString("group") == "1")
            }
            composable("post/{id}") { PostScreen(nav, it.arguments?.getString("id").orEmpty()) }
            composable("user/{id}") { ProfileScreen(nav, it.arguments?.getString("id").orEmpty()) }
            composable("search") { SearchScreen(nav) }
            composable("notifications") { NotificationsScreen() }
            composable("announcements") { AnnouncementsScreen() }
            composable("partners") { PartnersScreen(nav, "") }
            composable("partners/{placeId}") { PartnersScreen(nav, it.arguments?.getString("placeId").orEmpty()) }
            composable("achievements") { AchievementsScreen() }
            composable("leaderboards") { LeaderboardScreen() }
            composable("stats") { StatsScreen() }
            composable("help") { LegalScreen("說明", HELP) }
            composable("sos") { LegalScreen("安全", SOS) }
            composable("settings") { SettingsScreen(nav) }
            composable("privacy") { LegalScreen("隱私", PRIVACY) }
            composable("terms") { LegalScreen("使用條款", TERMS) }
        }
        val route = nav.currentBackStackEntryAsState().value?.destination?.route.orEmpty()
        val hide = route == "login" || route == "privacy" || route == "terms"
        if (token != null && !hide) BottomNav(nav, route)
    }
}

@Composable
fun Page(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .statusBarsPadding()
            .padding(horizontal = 20.dp)
            .padding(top = 12.dp, bottom = 128.dp),
        content = content,
    )
}

@Composable
private fun BottomNav(nav: NavHostController, route: String) {
    val items = listOf("feed" to "動態", "record" to "紀錄", "mountains" to "山岳", "partners" to "夥伴", "settings" to "我的")
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
        Row(
            Modifier
                .padding(horizontal = 12.dp)
                .navigationBarsPadding()
                .padding(bottom = 12.dp)
                .fillMaxWidth()
                .navGlass()
                .padding(6.dp),
        ) {
            val view = LocalView.current
            items.forEach { (dest, label) ->
                val active = route == dest || route.startsWith("$dest/")
                Text(
                    label,
                    color = if (active) Ink else Paper.copy(alpha = 0.78f),
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .weight(1f)
                        .then(if (active) Modifier.background(accentColor("mist"), RoundedCornerShape(20.dp)) else Modifier)
                        .clickable {
                            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                            nav.navigate(dest) {
                                popUpTo("feed") { saveState = true }
                                launchSingleTop = true
                                restoreState = true
                            }
                        }
                        .padding(vertical = 10.dp),
                    fontSize = 13.sp,
                )
            }
        }
    }
}

suspend fun showError(app: cc.huhm.tata.TataApp, error: Throwable, set: (String) -> Unit) {
    if (error is ApiException && error.status == 401) app.session.set(null)
    val extra = if (error is ApiException) error.reasons.joinToString("") else ""
    set((error.message ?: "失敗") + extra)
}

@Composable
fun rememberScope() = androidx.compose.runtime.rememberCoroutineScope()
