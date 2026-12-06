package cc.huhm.tata.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first

private val Context.sessionData by preferencesDataStore("tata_session")

class SessionStore(private val context: Context) {
    val token = MutableStateFlow<String?>(null)
    val ready = MutableStateFlow(false)
    private val key = stringPreferencesKey("token")

    suspend fun load() {
        token.value = context.sessionData.data.first()[key]
        ready.value = true
    }

    suspend fun set(value: String?) {
        context.sessionData.edit { prefs ->
            if (value == null) prefs.remove(key) else prefs[key] = value
        }
        token.value = value
    }
}
