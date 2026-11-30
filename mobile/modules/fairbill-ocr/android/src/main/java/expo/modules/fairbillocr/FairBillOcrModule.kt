package expo.modules.fairbillocr

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.PointF
import android.graphics.Rect
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.util.Log
import com.paddle.ocr.EngineConfig
import com.paddle.ocr.PaddleOCR
import com.paddle.ocr.PaddleOCRConfig
import com.paddle.ocr.util.OpenCVUtils
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlin.math.abs
import kotlin.math.atan
import kotlin.math.hypot

private const val OCR_LOG = "FairBillOCR"

private data class Fragment(val text: String, val bounds: Rect, val points: List<PointF>) {
  val height: Double get() {
    if (points.size < 4) return bounds.height().toDouble()
    return hypot((points[3].x - points[0].x).toDouble(), (points[3].y - points[0].y).toDouble())
  }

  fun tilt(): Double? {
    if (points.size < 4) return null
    val width = points[1].x - points[0].x
    if (width < 35) return null
    return ((points[1].y - points[0].y).toDouble() / width).takeIf { abs(it) <= 0.40 }
  }
}

// ML Kit sometimes returns a separate text block for each column of a bill.
// Rejoin fragments on the same baseline so a price stays beside its description.
private fun fastRead(result: Text): Map<String, Any?> {
  val fragments = result.textBlocks.flatMap { block ->
    block.lines.map { line ->
      val bounds = line.boundingBox ?: return mapOf("text" to result.text.takeIf { it.length <= 16_000 }, "skew" to 0.0)
      Fragment(line.text, bounds, line.cornerPoints?.map { PointF(it.x.toFloat(), it.y.toFloat()) }.orEmpty())
    }
  }
  val tilt = pageTilt(fragments)
  val text = pageText(fragments, tilt).takeIf { it.isNotBlank() && it.length <= 16_000 }
  return mapOf("text" to text, "skew" to Math.toDegrees(atan(tilt)))
}

private fun pageTilt(fragments: List<Fragment>): Double {
  val angles = fragments.mapNotNull(Fragment::tilt).sorted()
  return if (angles.size >= 3) angles[angles.size / 2] else 0.0
}

private fun pageText(fragments: List<Fragment>, tilt: Double = pageTilt(fragments)): String {
  fun baseline(fragment: Fragment) = fragment.bounds.exactCenterY() - tilt * fragment.bounds.exactCenterX()

  val rows = mutableListOf<MutableList<Fragment>>()
  for (fragment in fragments.sortedBy(::baseline)) {
    val row = rows.lastOrNull()
    val anchor = row?.first()
    if (row != null && anchor != null &&
      abs(baseline(anchor) - baseline(fragment)) <= minOf(anchor.height, fragment.height) * 0.53 &&
      row.none { other ->
        minOf(other.bounds.right, fragment.bounds.right) - maxOf(other.bounds.left, fragment.bounds.left) >
          minOf(other.bounds.width(), fragment.bounds.width()) * 0.2
      }
    ) {
      row.add(fragment)
    } else {
      rows.add(mutableListOf(fragment))
    }
  }
  return rows.joinToString("\n") { row ->
    row.sortedBy { it.bounds.left }.joinToString(" ") { it.text.trim() }
  }
}

private fun sampledBitmap(
  context: Context, uri: Uri, maxPixels: Int = 16_000_000, maxEdge: Int = 10_000, decode: Boolean = false,
): Pair<Bitmap, Int>? {
  val resolver = context.contentResolver
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
  val width = bounds.outWidth
  val height = bounds.outHeight
  require(width in 1..30_000 && height in 1..30_000 && width.toLong() * height <= 160_000_000) {
    "Choose a readable photo within the image size limit."
  }
  var sample = 1
  while (((width + sample - 1) / sample).toLong() * ((height + sample - 1) / sample) > maxPixels ||
    (maxOf(width, height) + sample - 1) / sample > maxEdge) sample *= 2
  if (sample == 1 && !decode) return null

  val orientation = resolver.openInputStream(uri)?.use {
    runCatching { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
      .getOrDefault(ExifInterface.ORIENTATION_NORMAL)
  }
  val options = BitmapFactory.Options().apply { inSampleSize = sample }
  val bitmap = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
    ?: throw IllegalArgumentException("The photo could not be opened.")
  val rotation = when (orientation) {
    ExifInterface.ORIENTATION_ROTATE_90, ExifInterface.ORIENTATION_TRANSVERSE -> 90
    ExifInterface.ORIENTATION_ROTATE_180 -> 180
    ExifInterface.ORIENTATION_ROTATE_270, ExifInterface.ORIENTATION_TRANSPOSE -> 270
    else -> 0
  }
  val flip = when (orientation) {
    ExifInterface.ORIENTATION_FLIP_HORIZONTAL, ExifInterface.ORIENTATION_TRANSPOSE, ExifInterface.ORIENTATION_TRANSVERSE -> -1f to 1f
    ExifInterface.ORIENTATION_FLIP_VERTICAL -> 1f to -1f
    else -> 1f to 1f
  }
  val source = if (flip.first == 1f && flip.second == 1f) bitmap
    else Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height,
      Matrix().apply { setScale(flip.first, flip.second) }, true).also { if (it !== bitmap) bitmap.recycle() }
  return source to rotation
}

class FairBillOcrModule : Module() {
  private val detailScan = Mutex()

  override fun definition() = ModuleDefinition {
    Name("FairBillOcr")

    AsyncFunction("readDetailedImage") Coroutine { uriString: String, skew: Double ->
      if (Build.VERSION.SDK_INT < 26) return@Coroutine null
      val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
      val uri = Uri.parse(uriString)
      require(uri.scheme in setOf("file", "content")) { "Choose a local image." }
      detailScan.withLock {
        withContext(Dispatchers.Default) {
          if (!OpenCVUtils.init(context)) return@withContext null
          val (sample, rotation) = sampledBitmap(context, uri, maxPixels = 5_000_000, maxEdge = 3200, decode = true)
            ?: return@withContext null
          val correction = skew.takeIf { abs(it) in 5.0..22.0 } ?: 0.0
          val angle = (rotation - correction).toFloat()
          val upright = if (angle == 0f) sample else Bitmap.createBitmap(
            sample, 0, 0, sample.width, sample.height, Matrix().apply { postRotate(angle) }, true,
          )
          val started = SystemClock.elapsedRealtime()
          try {
            val reader = PaddleOCR.create(context, PaddleOCRConfig(detMaxSideLimit = 2560, detMaxCandidates = 500,
              recScoreThresh = 0.55f, recBatchSize = 4), EngineConfig(numThreads = 2))
            try {
              val fragments = reader.recognize(upright).results.map { line ->
                val points = line.box.points
                val bounds = Rect(points.minOf { it.x }.toInt(), points.minOf { it.y }.toInt(),
                  points.maxOf { it.x }.toInt(), points.maxOf { it.y }.toInt())
                Fragment(line.text, bounds, points)
              }
              val text = pageText(fragments).takeIf { it.isNotBlank() && it.length <= 16_000 }
              if (Log.isLoggable(OCR_LOG, Log.DEBUG)) {
                Log.d(OCR_LOG, "Detailed OCR completed in ${SystemClock.elapsedRealtime() - started} ms; text=${text != null}")
              }
              text
            } finally {
              withContext(NonCancellable) { reader.release() }
            }
          } catch (_: LinkageError) {
            if (Log.isLoggable(OCR_LOG, Log.DEBUG)) Log.d(OCR_LOG, "Detailed OCR unavailable: native library")
            null
          } finally {
            if (upright !== sample) upright.recycle()
            sample.recycle()
          }
        }
      }
    }

    AsyncFunction("prepareUpload") { uriString: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val uri = Uri.parse(uriString)
      require(uri.scheme in setOf("file", "content")) { "Choose a local image." }
      val (sample, rotation) = sampledBitmap(context, uri) ?: return@AsyncFunction null
      val upright = if (rotation == 0) sample else Bitmap.createBitmap(
        sample, 0, 0, sample.width, sample.height, Matrix().apply { postRotate(rotation.toFloat()) }, true,
      )
      val output = File.createTempFile("fairbill-photo-", ".jpg", context.cacheDir)
      try {
        output.outputStream().use {
          check(upright.compress(Bitmap.CompressFormat.JPEG, 95, it)) { "The photo could not be resized." }
        }
        Uri.fromFile(output).toString()
      } catch (error: Exception) {
        output.delete()
        throw error
      } finally {
        if (upright !== sample) upright.recycle()
        sample.recycle()
      }
    }

    AsyncFunction("readImage") { uriString: String, skew: Double, promise: Promise ->
      val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
      val uri = Uri.parse(uriString)
      require(uri.scheme in setOf("file", "content")) { "Choose a local image." }
      val correction = skew.takeIf { abs(it) in 5.0..22.0 } ?: 0.0
      val prepared = if (correction == 0.0) sampledBitmap(context, uri)
        else sampledBitmap(context, uri, maxPixels = 5_000_000, maxEdge = 3200, decode = true)
      val bitmap = prepared?.let { (sample, rotation) ->
        if (correction == 0.0) sample else Bitmap.createBitmap(
          sample, 0, 0, sample.width, sample.height,
          Matrix().apply { postRotate((rotation - correction).toFloat()) }, true,
        ).also { if (it !== sample) sample.recycle() }
      }
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      try {
        val image = if (bitmap == null) InputImage.fromFilePath(context, uri)
          else InputImage.fromBitmap(bitmap, if (correction == 0.0) prepared?.second ?: 0 else 0)
        recognizer.process(image)
          .addOnSuccessListener { result ->
            val read = fastRead(result)
            if (Log.isLoggable(OCR_LOG, Log.DEBUG)) {
              Log.d(OCR_LOG, "Fast OCR completed; detected skew=${read["skew"]}; applied correction=$correction")
            }
            promise.resolve(read)
          }
          .addOnFailureListener { error ->
            promise.reject("ERR_DEVICE_OCR", "The photo could not be read on this device.", error)
          }
          .addOnCompleteListener { recognizer.close(); bitmap?.recycle() }
      } catch (error: Exception) {
        recognizer.close()
        bitmap?.recycle()
        throw error
      }
    }
  }
}
