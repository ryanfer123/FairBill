package expo.modules.fairbillandroidui

import android.content.Context
import android.net.ConnectivityManager
import android.os.SystemClock
import android.util.AtomicFile
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.SocketTimeoutException
import java.net.URL
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

internal object FairBillModelFiles {
  private const val bytes = 2_290_860_128L
  private const val checksum = "3d95ada2a122c9c0b42803317239b64b262ac9226a307ff895b3d87eec0c2acd"
  private const val adapterBytes = 525_600L
  private const val adapterChecksum = "04b49b951cf93162f8e74633c9f920a8882106484c89b4516234fc059142589c"
  private const val attemptTimeout = 15L * 60 * 1000
  private const val freeSpaceReserve = 256L * 1024 * 1024
  private const val modelUrl =
    "https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/resolve/" +
      "0314792d7f1f7e229411f620751375812bb9faf2/gemma-4-E2B-it-UD-IQ2_M.gguf"

  private data class Progress(val state: String, val downloaded: Long = 0)
  @Volatile private var progress = Progress("checking")

  fun status(supported: Boolean): Map<String, Any> {
    val state = if (supported) progress else Progress("unsupported")
    return mapOf("state" to state.state, "downloaded" to state.downloaded, "total" to bytes)
  }

  fun ready(context: Context): Pair<File, File>? {
    if (progress.state != "ready") return null
    val directory = directory(context)
    val base = File(directory, "base.gguf")
    val adapter = File(directory, "adapter.gguf")
    return if (base.length() == bytes && adapter.length() == adapterBytes) base to adapter else null
  }

  suspend fun prepare(context: Context, allowMetered: Boolean) {
    if (ready(context) != null) return
    val directory = directory(context)
    val partial = File(directory, "base.gguf.part")
    val base = File(directory, "base.gguf")
    val adapter = File(directory, "adapter.gguf")
    val marker = AtomicFile(File(directory, "verified"))
    progress = Progress("checking")
    try {
      check(directory.isDirectory || directory.mkdirs())
      val cached = base.length() == bytes && try {
        marker.readFully().decodeToString() == checksum
      } catch (_: IOException) { false }
      if (!cached) {
        if (partial.length() > bytes) check(partial.delete())
        val prefix = partial.length()
        if (prefix < bytes) {
          if (directory.usableSpace < bytes - prefix + freeSpaceReserve) {
            progress = Progress("storage_error", prefix)
            return
          }
          val connectivity = context.getSystemService(ConnectivityManager::class.java)
          if (connectivity?.activeNetwork == null) {
            progress = Progress("network_error", prefix)
            return
          }
          if (!allowMetered && connectivity.isActiveNetworkMetered) throw MeteredConnection()
          transfer(partial, connectivity, allowMetered)
        }
        progress = Progress("verifying", bytes)
        if (partial.length() != bytes || sha256(partial) != checksum) {
          check(partial.delete())
          progress = Progress("integrity_error")
          return
        }
        check(partial.renameTo(base))
        val output = marker.startWrite()
        try {
          output.write(checksum.encodeToByteArray())
          marker.finishWrite(output)
        } catch (error: IOException) {
          marker.failWrite(output)
          throw error
        }
      }
      if (adapter.length() != adapterBytes || sha256(adapter) != adapterChecksum) {
        val temporary = File(directory, "adapter.gguf.part")
        try {
          context.assets.open("fairbill-e2b/adapter.gguf").use { input ->
            temporary.outputStream().use { output -> input.copyTo(output) }
          }
          check(temporary.length() == adapterBytes && sha256(temporary) == adapterChecksum)
          check(temporary.renameTo(adapter))
        } finally {
          temporary.delete()
        }
      }
      progress = Progress("ready", bytes)
      // The install-time-pack QA build used this directory only for replaceable model files.
      val previous = File(context.noBackupFilesDir, "fairbill-e2b-v1")
      for (name in listOf("base.gguf", "base.gguf.part", "adapter.gguf")) File(previous, name).delete()
      previous.delete()
    } catch (error: CancellationException) {
      progress = Progress("checking", partial.length())
      throw error
    } catch (_: MeteredConnection) {
      progress = Progress("metered", partial.length())
    } catch (_: SocketTimeoutException) {
      progress = Progress("timeout", partial.length())
    } catch (_: IOException) {
      progress = Progress(if (directory.usableSpace < freeSpaceReserve) "storage_error" else "network_error", partial.length())
    } catch (_: Exception) {
      progress = Progress("setup_error", partial.length())
    }
  }

  private suspend fun transfer(partial: File, connectivity: ConnectivityManager, allowMetered: Boolean) {
    val offset = partial.length()
    progress = Progress("downloading", offset)
    val deadline = SystemClock.elapsedRealtime() + attemptTimeout
    val connection = open(offset, deadline)
    try {
      remaining(deadline)
      val response = connection.responseCode
      val start = when (response) {
        HttpsURLConnection.HTTP_PARTIAL -> {
          val range = connection.getHeaderField("Content-Range")
          if (range != "bytes $offset-${bytes - 1}/$bytes") throw IOException("Unexpected download range")
          offset
        }
        HttpsURLConnection.HTTP_OK -> 0L
        else -> throw IOException("The model download is temporarily unavailable")
      }
      val length = connection.getHeaderField("Content-Length")?.toLongOrNull()
      if (length != null && length != bytes - start) throw IOException("Unexpected model size")
      val encoding = connection.contentEncoding
      if (encoding != null && !encoding.equals("identity", ignoreCase = true)) throw IOException("Unexpected content encoding")

      connection.inputStream.use { input ->
        remaining(deadline)
        FileOutputStream(partial, start > 0).use { output ->
          val buffer = ByteArray(512 * 1024)
          var received = start
          var lastUpdate = 0L
          while (true) {
            currentCoroutineContext().ensureActive()
            remaining(deadline)
            val count = input.read(buffer)
            remaining(deadline)
            if (count < 0) break
            if (received + count > bytes) throw IOException("Unexpected model size")
            output.write(buffer, 0, count)
            received += count
            val now = SystemClock.elapsedRealtime()
            if (now - lastUpdate >= 400) {
              progress = Progress("downloading", received)
              lastUpdate = now
              if (!allowMetered && connectivity.isActiveNetworkMetered) throw MeteredConnection()
            }
          }
          output.fd.sync()
          if (received != bytes) throw IOException("Download interrupted")
        }
      }
    } finally {
      connection.disconnect()
    }
  }

  private fun open(offset: Long, deadline: Long): HttpsURLConnection {
    var url = URL(modelUrl)
    repeat(6) {
      val host = url.host.lowercase()
      if (url.protocol != "https" || url.userInfo != null || (url.port != -1 && url.port != 443) ||
        !(host == "huggingface.co" || host.endsWith(".cdn.hf.co") || host == "cas-bridge.xethub.hf.co")) {
        throw IOException("Unexpected model download host")
      }
      val connection = url.openConnection() as HttpsURLConnection
      connection.instanceFollowRedirects = false
      connection.connectTimeout = minOf(15_000L, remaining(deadline)).toInt()
      connection.readTimeout = minOf(20_000L, remaining(deadline)).toInt()
      connection.setRequestProperty("Accept-Encoding", "identity")
      if (offset > 0) connection.setRequestProperty("Range", "bytes=$offset-")
      try {
        if (connection.responseCode !in setOf(301, 302, 303, 307, 308)) return connection
        val location = connection.getHeaderField("Location") ?: throw IOException("Missing download redirect")
        url = URL(url, location)
      } catch (error: IOException) {
        connection.disconnect()
        throw error
      }
      connection.disconnect()
    }
    throw IOException("Too many download redirects")
  }

  private fun remaining(deadline: Long): Long {
    val remaining = deadline - SystemClock.elapsedRealtime()
    if (remaining <= 0) throw SocketTimeoutException("The model download attempt timed out")
    return remaining
  }

  private suspend fun sha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buffer = ByteArray(1024 * 1024)
      while (true) {
        currentCoroutineContext().ensureActive()
        val count = input.read(buffer)
        if (count < 0) break
        digest.update(buffer, 0, count)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  private fun directory(context: Context) = File(context.noBackupFilesDir, "fairbill-e2b-v2")
  private class MeteredConnection : IOException()
}
