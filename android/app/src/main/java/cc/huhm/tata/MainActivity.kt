package cc.huhm.tata

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import cc.huhm.tata.ui.TataRoot
import cc.huhm.tata.ui.TataTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            TataTheme {
                TataRoot(Modifier.fillMaxSize())
            }
        }
    }
}
