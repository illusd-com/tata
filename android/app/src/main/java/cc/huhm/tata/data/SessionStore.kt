package cc.huhm.tata.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first

private val Context.sessionData by preferencesDataStore("tata_session")

class SessionStore(private val context: Context) {
    val token = MutableStateFlow<String?>(null)
    val ready = MutableStateFlow(false)
    val onboarded = MutableStateFlow(false)
    private val key = stringPreferencesKey("token")
    private val seen = booleanPreferencesKey("onboarded")

    suspend fun load() {
        val prefs = context.sessionData.data.first()
        token.value = prefs[key]
        onboarded.value = prefs[seen] == true
        ready.value = true
    }

    suspend fun finishOnboarding() {
        context.sessionData.edit { it[seen] = true }
        onboarded.value = true
    }

    suspend fun set(value: String?) {
        context.sessionData.edit { prefs ->
            if (value == null) prefs.remove(key) else prefs[key] = value
        }
        token.value = value
    }
}
