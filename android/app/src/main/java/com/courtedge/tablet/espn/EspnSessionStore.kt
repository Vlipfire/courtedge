package com.courtedge.tablet.espn

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Stores the ESPN session encrypted with a key that never leaves the Android Keystore. */
class EspnSessionStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("espn_session", Context.MODE_PRIVATE)

    val savedAt: Long get() = prefs.getLong(SAVED_AT, 0)

    @Synchronized
    fun save(session: EspnSession) {
        val cipher = Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, key()) }
        val sealed = cipher.doFinal("${session.espnS2}\n${session.swid}".toByteArray())
        prefs.edit()
            .putString(DATA, Base64.encodeToString(cipher.iv + sealed, Base64.NO_WRAP))
            .putLong(SAVED_AT, System.currentTimeMillis())
            .apply()
    }

    @Synchronized
    fun load(): EspnSession? {
        val stored = prefs.getString(DATA, null) ?: return null
        return try {
            val bytes = Base64.decode(stored, Base64.NO_WRAP)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, IV_LENGTH))
            val (s2, swid) = String(cipher.doFinal(bytes, IV_LENGTH, bytes.size - IV_LENGTH)).split("\n")
            EspnSession.of(s2, swid)
        } catch (e: Exception) {
            // The key was lost or the data is damaged. Either way the user has to sign in again.
            clear()
            null
        }
    }

    @Synchronized
    fun clear() {
        prefs.edit().clear().apply()
    }

    private fun key(): SecretKey {
        val keyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        (keyStore.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val spec = KeyGenParameterSpec.Builder(
            ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE).apply { init(spec) }.generateKey()
    }

    private companion object {
        const val KEYSTORE = "AndroidKeyStore"
        const val ALIAS = "espn_session_key"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_LENGTH = 12
        const val DATA = "data"
        const val SAVED_AT = "savedAt"
    }
}
