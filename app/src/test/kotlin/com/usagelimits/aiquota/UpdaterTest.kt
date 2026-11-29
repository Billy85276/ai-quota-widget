package com.usagelimits.aiquota

import com.usagelimits.aiquota.update.CheckResult
import com.usagelimits.aiquota.update.Updater
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.IOException
import java.security.MessageDigest

class UpdaterTest {
    @get:Rule val folder = TemporaryFolder()
    private val server = MockWebServer()
    private val apk = ByteArray(200_000) { (it % 251).toByte() }
    private val sha = MessageDigest.getInstance("SHA-256").digest(apk).joinToString("") { "%02x".format(it) }

    @Before fun start() = server.start()

    @After fun stop() = server.shutdown()

    private fun updater(current: Long = 1000) = Updater(server.url("/update.json").toString(), current)

    private fun manifest(code: Long, url: String = "ai-quota.apk", checksum: String = sha) =
        """{"versionCode":$code,"versionName":"1.0.9","apkUrl":"$url","sha256":"$checksum","notes":"n"}"""

    private fun answer(body: String, code: Int = 200) =
        server.enqueue(MockResponse().setResponseCode(code).setBody(body))

    @Test fun `a newer build is offered with its address resolved against the manifest`() = runBlocking {
        answer(manifest(1001))
        val result = updater().check() as CheckResult.Available
        assertEquals(server.url("/ai-quota.apk").toString(), result.info.apkUrl)
    }

    @Test fun `the manifest says whether this is a full app update`() {
        val full = updater().parse("""{"versionCode":1001,"versionName":"1.0.1","apkUrl":"ai-quota.apk","sha256":"$sha","kind":"apk","sizeBytes":12345678}""")
        assertTrue(full.needsApk)
        assertEquals(12345678L, full.sizeBytes)
        val content = updater().parse("""{"versionCode":1001,"versionName":"1.0.1","apkUrl":"ai-quota.apk","sha256":"$sha","kind":"content"}""")
        assertFalse(content.needsApk)
        // 舊版 update.json 沒有 kind：視為要裝 APK；亂寫的值也一樣
        assertTrue(updater().parse("""{"versionCode":1001,"versionName":"1.0.1","apkUrl":"ai-quota.apk","sha256":"$sha"}""").needsApk)
        assertTrue(updater().parse("""{"versionCode":1001,"versionName":"1.0.1","apkUrl":"ai-quota.apk","sha256":"$sha","kind":"zzz"}""").needsApk)
    }

    @Test fun `the same build is up to date`() = runBlocking {
        answer(manifest(1000))
        assertEquals(CheckResult.UpToDate, updater().check())
    }

    @Test fun `a failed check is not reported as up to date`() = runBlocking {
        answer("", code = 404)
        assertTrue(updater().check() is CheckResult.Failed)
        answer("<html>not json</html>")
        assertTrue(updater().check() is CheckResult.Failed)
    }

    @Test fun `a download from another server is refused`() = runBlocking {
        answer(manifest(1001, url = "https://example.com/evil.apk"))
        assertTrue(updater().check() is CheckResult.Failed)
    }

    @Test fun `only a file matching the checksum is kept`() = runBlocking {
        val directory = folder.newFolder()
        answer(manifest(1001))
        val good = (updater().check() as CheckResult.Available).info
        server.enqueue(MockResponse().setBody(Buffer().write(apk)))
        val file = updater().download(good, directory) {}
        assertEquals(apk.size.toLong(), file.length())

        val bad = good.copy(versionCode = 1002, sha256 = "0".repeat(64))
        server.enqueue(MockResponse().setBody(Buffer().write(apk)))
        val failure = runCatching { updater().download(bad, directory) {} }.exceptionOrNull()
        assertTrue(failure is IOException)
        assertFalse(directory.listFiles().orEmpty().any { it.name.contains("1002") })
    }
}
