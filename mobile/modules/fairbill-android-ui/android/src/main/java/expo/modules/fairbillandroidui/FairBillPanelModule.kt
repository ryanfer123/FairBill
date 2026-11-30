package expo.modules.fairbillandroidui

import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.util.TypedValue
import android.view.View
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.core.view.ViewCompat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.views.ExpoView
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class FairBillPanelModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FairBillPanel")
    AsyncFunction("openDialer") Coroutine { number: String ->
      require(Regex("^\\+?\\d{6,15}$").matches(number))
      withContext(Dispatchers.Main) {
        val activity = checkNotNull(appContext.currentActivity)
        activity.startActivity(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null)))
      }
    }
    View(FairBillPanelView::class) {
      Prop("content") { view: FairBillPanelView, content: PanelContent -> view.bind(content) }
    }
  }
}

data class PanelContent(
  @Field val stage: String = "",
  @Field val title: String = "",
  @Field val detail: String = "",
  @Field val metadata: String = "",
  @Field val busy: Boolean = false,
  @Field val dark: Boolean = false,
  @Field val ink: String = "#21271F",
  @Field val muted: String = "#414F40",
  @Field val accent: String = "#31563D",
  @Field val surface: String = "#FFFDF4",
  @Field val outline: String = "#21271F"
) : Record

class FairBillPanelView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true

  private val density get() = resources.displayMetrics.density
  private val stage = label(13f, bold = true)
  private val headline = label(25f, bold = true).also { ViewCompat.setAccessibilityHeading(it, true) }
  private val detail = label(16f)
  private val metadata = label(14f, bold = true)
  private val progress = ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal).apply {
    isIndeterminate = true
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }
  private val card = LinearLayout(context).apply {
    orientation = VERTICAL
    setPadding(dp(16), dp(13), dp(16), dp(13))
    addRow(stage)
    addRow(headline, 3)
    addRow(detail, 5)
    addRow(metadata, 8)
    addRow(progress, 6)
  }
  private var publishedHeight = 0

  init {
    orientation = VERTICAL
    addView(card, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
  }

  fun bind(content: PanelContent) {
    val ink = Color.parseColor(content.ink)
    val muted = Color.parseColor(content.muted)
    val accent = Color.parseColor(content.accent)
    stage.update(content.stage, if (content.dark) muted else accent)
    headline.update(content.title, ink)
    headline.accessibilityLiveRegion = if (content.busy) ACCESSIBILITY_LIVE_REGION_POLITE else ACCESSIBILITY_LIVE_REGION_NONE
    detail.update(content.detail, muted)
    metadata.update(content.metadata, ink)
    progress.visibility = if (content.busy) VISIBLE else GONE
    progress.indeterminateTintList = ColorStateList.valueOf(accent)
    card.background = GradientDrawable().apply {
      cornerRadius = dp(12).toFloat()
      setColor(Color.parseColor(content.surface))
      setStroke(dp(1), Color.parseColor(content.outline))
    }
    reportHeight(width)
  }

  override fun onSizeChanged(width: Int, height: Int, oldWidth: Int, oldHeight: Int) {
    super.onSizeChanged(width, height, oldWidth, oldHeight)
    if (width != oldWidth) reportHeight(width)
  }

  private fun reportHeight(width: Int) {
    if (width <= 0) return
    card.measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED))
    val height = card.measuredHeight
    if (height == publishedHeight) return
    publishedHeight = height
    shadowNodeProxy.setStyleSize(null, height.toDouble() / density)
  }

  private fun TextView.update(value: String, tint: Int) {
    text = value
    setTextColor(tint)
    visibility = if (value.isBlank()) GONE else VISIBLE
  }

  private fun label(size: Float, bold: Boolean = false) = TextView(context).apply {
    setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
    includeFontPadding = false
    if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
  }

  private fun LinearLayout.addRow(view: View, gap: Int = 0) {
    addView(view, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = dp(gap) })
  }

  private fun dp(value: Int) = (value * density).roundToInt()
}
