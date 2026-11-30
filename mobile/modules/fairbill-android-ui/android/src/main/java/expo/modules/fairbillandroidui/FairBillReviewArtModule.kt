package expo.modules.fairbillandroidui

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import androidx.core.graphics.PathParser
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.views.ExpoView

class FairBillReviewArtModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FairBillReviewArt")
    View(FairBillReviewArtView::class) {
      Prop("layers") { view: FairBillReviewArtView, layers: List<ArtLayer> ->
        view.setLayers(layers)
      }
      Prop("compact") { view: FairBillReviewArtView, compact: Boolean ->
        view.setCompact(compact)
      }
    }
  }
}

data class ArtLayer(
  @Field val path: String = "",
  @Field val fill: String? = null,
  @Field val stroke: String? = null,
  @Field val strokeWidth: Float = 2.8f
) : Record

class FairBillReviewArtView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private data class DrawableLayer(val path: Path, val fill: Int?, val stroke: Int?, val strokeWidth: Float)

  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
  }
  private var artwork = emptyList<DrawableLayer>()
  private var compact = false

  init {
    setWillNotDraw(false)
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
  }

  fun setLayers(layers: List<ArtLayer>) {
    artwork = layers.mapNotNull { layer ->
      val path = PathParser.createPathFromPathData(layer.path) ?: return@mapNotNull null
      DrawableLayer(path, layer.fill?.let(Color::parseColor), layer.stroke?.let(Color::parseColor), layer.strokeWidth)
    }
    invalidate()
  }

  fun setCompact(value: Boolean) {
    compact = value
    invalidate()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val artWidth = if (compact) 24f else 84f
    val artHeight = if (compact) 24f else 78f
    val scale = minOf(width / artWidth, height / artHeight)
    if (scale <= 0) return
    val saved = canvas.save()
    canvas.translate((width - artWidth * scale) / 2f, (height - artHeight * scale) / 2f)
    canvas.scale(scale, scale)
    for (layer in artwork) {
      layer.fill?.let { fill ->
        paint.color = fill
        paint.style = Paint.Style.FILL
        canvas.drawPath(layer.path, paint)
      }
      layer.stroke?.let { stroke ->
        paint.color = stroke
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = layer.strokeWidth
        canvas.drawPath(layer.path, paint)
      }
    }
    canvas.restoreToCount(saved)
  }
}
