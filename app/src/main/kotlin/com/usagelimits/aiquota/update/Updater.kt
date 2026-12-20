package com.usagelimits.aiquota.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import kotlin.coroutines.coroutineContext

/** What the published `update.json` says about the newest build. */
data class UpdateInfo(
    val versionCode: Long,
    val versionName: String,
    val apkUrl: String,
    val sha256: String,
    val notes: String,
    /** "apk" = 要安裝新的 APK；"content" = 只更新內容、不用重裝（目前所有發行都是 apk）。 */
    val kind: String = "apk",
    val sizeBytes: Long = 0,
    /** 這次改了什麼的 GitHub 連結（commit 或 compare 頁）；沒有就空字串。 */
    val changeUrl: String = "",
) {
    val needsApk: Boolean get() = kind != "content"
}

/** A failed check is its own answer: it must never read as "you are up to date". */
sealed interface CheckResult {
    data class Available(val info: UpdateInfo) : CheckResult
    data object UpToDate : CheckResult
    data class Failed(val reason: String) : CheckResult
}

class Updater(
    private val manifestUrl: String,
    private val currentVersionCode: Long,
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build(),
) {

    suspend fun check(): CheckResult = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder().url(manifestUrl).header("Cache-Control", "no-cache").build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return@withContext CheckResult.Failed("HTTP ${response.code}")
                val info = parse(response.body.string())
                if (info.versionCode > currentVersionCode) CheckResult.Available(info) else CheckResult.UpToDate
            }
        } catch (e: IOException) {
            CheckResult.Failed(e.javaClass.simpleName)
        } catch (e: IllegalArgumentException) {
            CheckResult.Failed(e.message ?: "bad manifest")
        }
    }

    /**
     * Reads a manifest. The download must come from the manifest's own server over the same
     * scheme, so a tampered or mistyped manifest cannot point the app somewhere else.
     */
    fun parse(text: String): UpdateInfo {
        val json = Json.parseToJsonElement(text).jsonObject
        fun string(key: String): String =
            requireNotNull(json[key]?.jsonPrimitive?.content?.takeIf { it.isNotBlank() }) { "missing $key" }

        val base = requireNotNull(manifestUrl.toHttpUrlOrNull()) { "bad manifest address" }
        val apk = requireNotNull(base.resolve(string("apkUrl"))) { "bad apk address" }
        require(apk.scheme == base.scheme && apk.host == base.host && apk.port == base.port) {
            "apk is on another server"
        }
        val sha = string("sha256").lowercase()
        require(sha.length == 64 && sha.all { it in "0123456789abcdef" }) { "bad checksum" }
        return UpdateInfo(
            versionCode = requireNotNull(string("versionCode").toLongOrNull()) { "bad versionCode" },
            versionName = string("versionName"),
            apkUrl = apk.toString(),
            sha256 = sha,
            notes = json["notes"]?.jsonPrimitive?.content.orEmpty(),
            kind = json["kind"]?.jsonPrimitive?.content?.takeIf { it == "apk" || it == "content" } ?: "apk",
            sizeBytes = json["sizeBytes"]?.jsonPrimitive?.content?.toLongOrNull() ?: 0L,
            // 只收 GitHub 的網址，避免被竄改的清單把人帶去別的網站
            changeUrl = json["changeUrl"]?.jsonPrimitive?.content?.takeIf { it.startsWith("https://github.com/") }.orEmpty(),
        )
    }

    /** Downloads into [directory], keeping only a file whose checksum matches the manifest. */
    suspend fun download(info: UpdateInfo, directory: File, onProgress: (Int) -> Unit): File =
        withContext(Dispatchers.IO) {
            directory.mkdirs()
            val target = File(directory, "ai-quota-${info.versionCode}.apk")
            if (target.isFile && sha256(target) == info.sha256) return@withContext target
            directory.listFiles()?.forEach { it.delete() }
            val part = File(directory, target.name + ".part")
            client.newCall(Request.Builder().url(info.apkUrl).build()).execute().use { response ->
                if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
                val total = response.body.contentLength()
                val digest = MessageDigest.getInstance("SHA-256")
                response.body.byteStream().use { input ->
                    part.outputStream().use { output ->
                        val buffer = ByteArray(64 * 1024)
                        var done = 0L
                        var shown = -1
                        while (true) {
                            coroutineContext.ensureActive()
                            val read = input.read(buffer)
                            if (read < 0) break
                            output.write(buffer, 0, read)
                            digest.update(buffer, 0, read)
                            done += read
                            val percent = if (total > 0) (done * 100 / total).toInt() else 0
                            if (percent != shown) {
                                shown = percent
                                onProgress(percent)
                            }
                        }
                    }
                }
                if (digest.digest().toHex() != info.sha256) {
                    part.delete()
                    throw IOException("checksum mismatch")
                }
            }
            if (!part.renameTo(target)) throw IOException("could not save the download")
            target
        }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().toHex()
    }

    private fun ByteArray.toHex() = joinToString("") { "%02x".format(it) }

    companion object {
        fun updateDirectory(context: Context) = File(context.cacheDir, "updates")

        fun canInstall(context: Context) = context.packageManager.canRequestPackageInstalls()

        fun openInstallPermission(context: Context) = context.startActivity(
            Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )

        /** Opens the system installer; Android always asks the person to confirm. */
        fun install(context: Context, apk: File) {
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", apk)
            context.startActivity(
                Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        }
    }
}
