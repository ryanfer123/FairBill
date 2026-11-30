package expo.modules.fairbillandroidui

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.SystemClock
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.InputStream
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext
import org.json.JSONObject

class FairBillOrchestratorModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FairBillOrchestrator")
    AsyncFunction("prepare").Coroutine<Unit> {
      val context = appContext.reactContext?.applicationContext
      if (context != null && engineLoaded && worker.tryLock()) {
        try {
          withContext(Dispatchers.IO) { runCatching { modelFiles(context) } }
        } finally {
          worker.unlock()
        }
      }
      Unit
    }

    AsyncFunction("choose") Coroutine { tools: List<String> ->
      val context = appContext.reactContext?.applicationContext
      if (context == null || !engineLoaded || !validMenu(tools) || !worker.tryLock()) {
        null
      } else {
        try {
          withContext(Dispatchers.IO) { choose(context, tools) }
        } finally {
          worker.unlock()
        }
      }
    }
  }

  private fun choose(context: Context, tools: List<String>): String? {
    val manager = context.getSystemService(ActivityManager::class.java) ?: return null
    val memory = ActivityManager.MemoryInfo().also(manager::getMemoryInfo)
    if (memory.lowMemory || memory.totalMem < MIN_TOTAL_MEMORY || memory.availMem < MIN_AVAILABLE_MEMORY) return null

    return try {
      val (base, adapter) = modelFiles(context) ?: return null
      val options = tools.joinToString("\n") { "- $it: ${toolDescriptions.getValue(it)}" }
      val prompt = "Choose the next useful tool from this billing workflow.\n" +
        "Available tools (each has passed its prerequisites):\n$options\n" +
        "Return only one compact JSON object with the action key.\n"
      val alternatives = tools.joinToString(" | ") { "\"$it\"" }
      val grammar = "root ::= \"{\\\"action\\\":\\\"\" ($alternatives) \"\\\"}\""
      val output = select(base.path, adapter.path, prompt, grammar) ?: return null
      val decoded = JSONObject(output)
      decoded.optString("action").takeIf { decoded.length() == 1 && it in tools }
    } catch (_: Exception) {
      null
    }
  }

  private fun modelFiles(context: Context): Pair<File, File>? {
    val directory = File(context.noBackupFilesDir, "fairbill-e2b-v1").apply { mkdirs() }
    val base = File(directory, "base.gguf")
    val adapter = File(directory, "adapter.gguf")
    if (!base.isFile || base.length() != BASE_BYTES) {
      if (SystemClock.elapsedRealtime() < retryPreparationAfter) return null
      retryPreparationAfter = SystemClock.elapsedRealtime() + 60_000
      File(directory, "base.gguf.part").delete()
      if (directory.usableSpace < BASE_BYTES + MIN_FREE_AFTER_COPY) return null
      installAsset(context, BASE_PARTS, base, BASE_BYTES, BASE_SHA256)
    }
    if (!adapter.isFile || adapter.length() != ADAPTER_BYTES) {
      installAsset(context, listOf("adapter.gguf"), adapter, ADAPTER_BYTES, ADAPTER_SHA256)
    }
    return base to adapter
  }

  private fun installAsset(context: Context, assetNames: List<String>, destination: File,
                           bytes: Long, sha256: String) {
    val temporary = File(destination.parentFile, "${destination.name}.part")
    val digest = MessageDigest.getInstance("SHA-256")
    var total = 0L
    try {
      temporary.outputStream().use { output ->
        val buffer = ByteArray(1024 * 1024)
        for (name in assetNames) {
          context.assets.open("fairbill-e2b/$name").use { input: InputStream ->
            while (true) {
              val count = input.read(buffer)
              if (count < 0) break
              total += count
              check(total <= bytes)
              digest.update(buffer, 0, count)
              output.write(buffer, 0, count)
            }
          }
        }
        output.fd.sync()
      }
      check(total == bytes && digest.digest().joinToString("") { "%02x".format(it) } == sha256)
      check(temporary.renameTo(destination))
    } finally {
      temporary.delete()
    }
  }

  private fun validMenu(tools: List<String>): Boolean {
    val distinct = tools.toSet()
    return tools.size in 2..4 && distinct.size == tools.size && distinct.all(toolDescriptions::containsKey)
  }

  private external fun select(base: String, adapter: String, prompt: String, grammar: String): String?

  companion object {
    private const val BASE_BYTES = 2_290_860_128L
    private const val ADAPTER_BYTES = 525_600L
    private const val BASE_SHA256 = "3d95ada2a122c9c0b42803317239b64b262ac9226a307ff895b3d87eec0c2acd"
    private const val ADAPTER_SHA256 = "04b49b951cf93162f8e74633c9f920a8882106484c89b4516234fc059142589c"
    private const val MIN_TOTAL_MEMORY = 5L * 1024 * 1024 * 1024
    private const val MIN_AVAILABLE_MEMORY = 2560L * 1024 * 1024
    private const val MIN_FREE_AFTER_COPY = 512L * 1024 * 1024
    private val BASE_PARTS = listOf("base-0.gguf.part", "base-1.gguf.part")
    private val worker = Mutex()
    private var retryPreparationAfter = 0L
    private val engineLoaded by lazy {
      Build.SUPPORTED_ABIS.firstOrNull() == "arm64-v8a" && try {
        System.loadLibrary("fairbill_orchestrator")
        true
      } catch (_: UnsatisfiedLinkError) {
        false
      }
    }
    private val toolDescriptions = mapOf(
      "duplicates" to "Review repeated charges with matching order and date evidence",
      "arithmetic" to "Review a line whose listed quantity and unit price disagree with its amount",
      "quantities" to "Review a quantity question with linked evidence",
      "settlement" to "Review an insurance settlement question with linked evidence",
      "patient_report" to "Review a charge the patient marked as care they did not receive",
      "deskew" to "Straighten a tilted photo and repeat the lightweight text read",
      "detailed_ocr" to "Use the table reader to recover line items from a difficult photo",
      "service_record" to "Find a dated care record that may explain a repeated or disputed charge",
      "policy" to "Find the insurance policy clause relevant to a settlement deduction",
      "ledger_total" to "Reconcile a mismatch between the printed total and manually entered charges",
      "ledger_repeat" to "Compare manually entered lines with matching descriptions, quantities and amounts"
    )
  }
}
