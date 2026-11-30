package expo.modules.fairbillocr

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.Rect
import android.media.ExifInterface
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import kotlin.math.abs
import kotlin.math.hypot

private data class Fragment(val line: Text.Line, val bounds: Rect) {
  val height: Double get() {
    val points = line.cornerPoints ?: return bounds.height().toDouble()
    if (points.size < 4) return bounds.height().toDouble()
    return hypot((points[3].x - points[0].x).toDouble(), (points[3].y - points[0].y).toDouble())
  }

  fun tilt(): Double? {
    val points = line.cornerPoints ?: return null
    if (points.size < 4) return null
    val width = points[1].x - points[0].x
    if (width < 35) return null
    return ((points[1].y - points[0].y).toDouble() / width).takeIf { abs(it) <= 0.25 }
  }
}

// ML Kit sometimes returns a separate text block for each column of a bill.
// Rejoin fragments on the same baseline so a price stays beside its description.
private fun pageText(result: Text): String {
  val fragments = result.textBlocks.flatMap { block ->
    block.lines.map { line ->
      val bounds = line.boundingBox ?: return result.text
      Fragment(line, bounds)
    }
  }
  val angles = fragments.mapNotNull(Fragment::tilt).sorted()
  val tilt = if (angles.size >= 3) angles[angles.size / 2] else 0.0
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
    row.sortedBy { it.bounds.left }.joinToString(" ") { it.line.text.trim() }
  }
}

private fun sampledBitmap(context: Context, uri: Uri): Pair<Bitmap, Int>? {
  val resolver = context.contentResolver
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
  val width = bounds.outWidth
  val height = bounds.outHeight
  require(width in 1..30_000 && height in 1..30_000 && width.toLong() * height <= 160_000_000) {
    "Choose a readable photo within the image size limit."
  }
  var sample = 1
  while ((width / sample).toLong() * (height / sample) > 16_000_000 ||
    maxOf(width, height) / sample > 10_000) sample *= 2
  if (sample == 1) return null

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
  override fun definition() = ModuleDefinition {
    Name("FairBillOcr")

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

    AsyncFunction("readImage") { uriString: String, promise: Promise ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val uri = Uri.parse(uriString)
      require(uri.scheme in setOf("file", "content")) { "Choose a local image." }
      val prepared = sampledBitmap(context, uri)
      val bitmap = prepared?.first
      val image = if (prepared == null) InputImage.fromFilePath(context, uri)
        else InputImage.fromBitmap(prepared.first, prepared.second)
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      try {
        recognizer.process(image)
          .addOnSuccessListener { result ->
            val text = pageText(result)
            promise.resolve(text.takeIf { it.isNotBlank() && it.length <= 16000 })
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
