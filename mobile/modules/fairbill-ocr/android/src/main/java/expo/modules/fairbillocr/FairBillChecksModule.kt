package expo.modules.fairbillocr

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.PersistableBundle
import android.os.SystemClock
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val REVIEW_JOB_ID = 84951
private const val TOKEN = "reviewToken"
private const val FEATURE_COUNT = 4
private const val MAX_CANDIDATES = 24
private const val SLOT_LIFETIME_MS = 10 * 60 * 1000L

// The system receives an opaque token. All candidate features stay in app memory.
private object ReviewSlot {
  private data class Pending(
    val token: String,
    val features: List<Double>,
    val weights: List<Double>,
    val expires: Long,
  )

  private var pending: Pending? = null
  private var result: Int? = null

  @Synchronized
  fun start(token: String, features: List<Double>, weights: List<Double>): Boolean {
    if (current(token) != null) return false
    pending = Pending(token, features.toList(), weights.toList(), SystemClock.elapsedRealtime() + SLOT_LIFETIME_MS)
    result = null
    return true
  }

  @Synchronized
  fun read(token: String): Int? = if (current(token) != null) result else null

  fun complete(token: String): Int? {
    val work = synchronized(this) { current(token) } ?: return null
    val best = (0 until work.features.size / FEATURE_COUNT).maxByOrNull { index ->
      work.weights.indices.sumOf { feature ->
        work.features[index * FEATURE_COUNT + feature] * work.weights[feature]
      }
    } ?: return null
    return synchronized(this) {
      if (current(token) !== work) return@synchronized null
      result = best
      best
    }
  }

  @Synchronized
  fun clear() {
    pending = null
    result = null
  }

  private fun current(token: String): Pending? {
    val work = pending ?: return null
    if (work.expires <= SystemClock.elapsedRealtime()) {
      clear()
      return null
    }
    return work.takeIf { it.token == token }
  }
}

class FairBillReviewJob : JobService() {
  private var worker: Job? = null

  override fun onStartJob(params: JobParameters): Boolean {
    val token = params.extras.getString(TOKEN) ?: return false
    worker?.cancel()
    worker = CoroutineScope(Dispatchers.Main).launch {
      withContext(Dispatchers.Default) { ReviewSlot.complete(token) }
      jobFinished(params, false)
    }
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    worker?.cancel()
    return false
  }

  override fun onDestroy() {
    worker?.cancel()
    super.onDestroy()
  }
}

class FairBillChecksModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FairBillChecks")

    AsyncFunction("startReview") { token: String, features: List<Double>, weights: List<Double> ->
      require(token.matches(Regex("[a-f0-9]{64}")))
      require(features.isNotEmpty() && features.size <= FEATURE_COUNT * MAX_CANDIDATES && features.size % FEATURE_COUNT == 0)
      require(features.all { it.isFinite() && it in 0.0..3.0 })
      require(weights.size == FEATURE_COUNT && weights.all { it.isFinite() && it in -10.0..10.0 })

      val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
      if (ReviewSlot.start(token, features, weights)) {
        val scheduler = context.getSystemService(JobScheduler::class.java)
        val extras = PersistableBundle().apply { putString(TOKEN, token) }
        val info = JobInfo.Builder(REVIEW_JOB_ID, ComponentName(context, FairBillReviewJob::class.java))
          .setMinimumLatency(1)
          .setExtras(extras)
          .build()
        scheduler?.schedule(info)
      }
    }

    AsyncFunction("readReview") { token: String -> ReviewSlot.read(token) }

    AsyncFunction("completeReview") Coroutine { token: String ->
      withContext(Dispatchers.Default) { ReviewSlot.complete(token) }
    }

    AsyncFunction("reviewAlertStatus") { owner: String ->
      val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
      FairBillReviewAlerts.status(context, owner)
    }

    AsyncFunction("setReviewAlerts") { owner: String, enabled: Boolean ->
      val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
      FairBillReviewAlerts.setEnabled(context, owner, enabled)
    }

    AsyncFunction("postReviewAlert") { owner: String, caseKey: String, revisionKey: String, caseId: String ->
      val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
      FairBillReviewAlerts.post(context, owner, caseKey, revisionKey, caseId)
    }

    AsyncFunction("dismissReviewAlert") { caseKey: String ->
      val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
      FairBillReviewAlerts.dismiss(context, caseKey)
    }

    AsyncFunction("clearReview") {
      val context = appContext.reactContext?.applicationContext
      ReviewSlot.clear()
      context?.getSystemService(JobScheduler::class.java)?.cancel(REVIEW_JOB_ID)
      context?.let(FairBillReviewAlerts::clear)
    }
  }
}
