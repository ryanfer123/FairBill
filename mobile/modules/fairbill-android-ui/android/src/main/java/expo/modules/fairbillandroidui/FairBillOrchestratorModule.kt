package expo.modules.fairbillandroidui

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext
import org.json.JSONObject

class FairBillOrchestratorModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FairBillOrchestrator")
    AsyncFunction("modelStatus") { FairBillModelFiles.status(supported()) }

    AsyncFunction("prepareModel") Coroutine { allowMetered: Boolean ->
      val context = appContext.reactContext?.applicationContext
      if (context != null && supported() && worker.tryLock()) {
        try {
          withContext(Dispatchers.IO) { FairBillModelFiles.prepare(context, allowMetered) }
        } finally {
          worker.unlock()
        }
      }
      FairBillModelFiles.status(supported())
    }

    AsyncFunction("choose") Coroutine { tools: List<String> ->
      chooseWithModel(tools)
    }
    AsyncFunction("chooseSource") Coroutine { tools: List<String>, priority: String ->
      if (priority !in tools || tools.any { it !in sourceFacts }) null else chooseWithModel(tools, sourceFacts[priority])
    }
  }

  private suspend fun chooseWithModel(tools: List<String>, direction: String? = null): String? {
    val context = appContext.reactContext?.applicationContext ?: return null
    if (!engineLoaded || !validMenu(tools) || !worker.tryLock()) return null
    return try {
      withContext(Dispatchers.IO) { choose(context, tools, direction) }
    } finally {
      worker.unlock()
    }
  }

  private fun choose(context: Context, tools: List<String>, direction: String?): String? {
    val manager = context.getSystemService(ActivityManager::class.java) ?: return null
    val memory = ActivityManager.MemoryInfo().also(manager::getMemoryInfo)
    if (memory.lowMemory || memory.totalMem < MIN_TOTAL_MEMORY || memory.availMem < MIN_AVAILABLE_MEMORY) return null

    return try {
      val (base, adapter) = FairBillModelFiles.ready(context) ?: return null
      val options = tools.joinToString("\n") { "- $it: ${toolDescriptions.getValue(it)}" }
      val prompt = "Choose the next useful tool from this billing workflow.\n" +
        (direction?.let { "Case direction: $it\n" } ?: "") +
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

  private fun supported(): Boolean {
    if (!engineLoaded) return false
    val manager = appContext.reactContext?.getSystemService(ActivityManager::class.java) ?: return true
    return ActivityManager.MemoryInfo().also(manager::getMemoryInfo).totalMem >= MIN_TOTAL_MEMORY
  }

  private fun validMenu(tools: List<String>): Boolean {
    val distinct = tools.toSet()
    return tools.size in 2..4 && distinct.size == tools.size && distinct.all(toolDescriptions::containsKey)
  }

  private external fun select(base: String, adapter: String, prompt: String, grammar: String): String?

  companion object {
    private const val MIN_TOTAL_MEMORY = 5L * 1024 * 1024 * 1024
    private const val MIN_AVAILABLE_MEMORY = 2560L * 1024 * 1024
    private val worker = Mutex()
    private val engineLoaded by lazy {
      Build.SUPPORTED_ABIS.firstOrNull() == "arm64-v8a" && try {
        System.loadLibrary("fairbill_orchestrator")
        true
      } catch (_: UnsatisfiedLinkError) {
        false
      }
    }
    private val sourceFacts = mapOf(
      "source_tariff" to "A supported tariff code and date appear on a possible matching hospital invoice.",
      "source_insurance" to "The current reviewed case has an open insurance deduction question.",
      "source_schemes" to "A city coverage guide is available and no urgent deduction or matched tariff takes priority.",
      "source_hospital" to "The patient confirmed a treatment hospital with an official assistance source and no higher-priority billing question."
    )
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
      "ledger_repeat" to "Compare manually entered lines with matching descriptions, quantities and amounts",
      "source_tariff" to "Review a supported hospital tariff, then ask the patient to confirm campus, category and date",
      "source_insurance" to "Check a settlement and obtain or verify the applicable insurance policy",
      "source_schemes" to "Show official coverage routes for the selected city and ask the patient to verify eligibility",
      "source_hospital" to "Show the assistance desk and official source for the confirmed treatment hospital"
    )
  }
}
