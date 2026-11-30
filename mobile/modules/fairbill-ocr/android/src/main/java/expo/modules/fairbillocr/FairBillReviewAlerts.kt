package expo.modules.fairbillocr

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build

internal object FairBillReviewAlerts {
  private const val CHANNEL = "fairbill_bill_review"
  private const val ID = 84952
  private const val OWNER = "owner"
  private const val POSTED = "posted"
  private const val CURRENT = "current"
  private val digest = Regex("[a-f0-9]{64}")
  private val caseIdFormat = Regex("[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}")

  private fun prefs(context: Context) =
    context.getSharedPreferences("fairbill_review_alerts", Context.MODE_PRIVATE)

  private fun channel(manager: NotificationManager) {
    if (Build.VERSION.SDK_INT < 26) return
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL, "Bill review alerts", NotificationManager.IMPORTANCE_DEFAULT).apply {
        lockscreenVisibility = Notification.VISIBILITY_SECRET
      },
    )
  }

  @Synchronized
  fun status(context: Context, owner: String): String {
    require(digest.matches(owner))
    if (prefs(context).getString(OWNER, null) != owner) return "off"
    val manager = context.getSystemService(NotificationManager::class.java) ?: return "blocked"
    return if (manager.areNotificationsEnabled() && (Build.VERSION.SDK_INT < 26 ||
      manager.getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE)
    ) "on" else "blocked"
  }

  @Synchronized
  fun setEnabled(context: Context, owner: String, enabled: Boolean): String {
    require(digest.matches(owner))
    val previous = prefs(context).getString(OWNER, null)
    if (previous != owner || !enabled) clear(context)
    if (enabled) {
      context.getSystemService(NotificationManager::class.java)?.let(::channel)
      prefs(context).edit().putString(OWNER, owner).apply()
    }
    return status(context, owner)
  }

  @Synchronized
  fun post(context: Context, owner: String, caseKey: String, revisionKey: String, caseId: String) {
    require(digest.matches(caseKey) && digest.matches(revisionKey) && caseIdFormat.matches(caseId))
    if (status(context, owner) != "on") return
    val settings = prefs(context)
    val posted = settings.getString(POSTED, "").orEmpty().split(',').filter(String::isNotEmpty)
    if (revisionKey in posted) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
    launch.action = Intent.ACTION_VIEW
    launch.data = Uri.parse("fairbill:///case/$caseId")
    val open = PendingIntent.getActivity(context, ID, launch, PendingIntent.FLAG_IMMUTABLE)
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, CHANNEL) else Notification.Builder(context)
    val notification = builder.setSmallIcon(R.drawable.fairbill_notification)
      .setContentTitle("FairBill has a suggestion")
      .setContentText("Open FairBill to see what to check.")
      .setVisibility(Notification.VISIBILITY_SECRET)
      .setContentIntent(open)
      .setAutoCancel(true)
      .build()
    manager.notify(ID, notification)
    settings.edit().putString(CURRENT, caseKey)
      .putString(POSTED, (posted + revisionKey).takeLast(64).joinToString(",")).apply()
  }

  @Synchronized
  fun dismiss(context: Context, caseKey: String) {
    val settings = prefs(context)
    if (settings.getString(CURRENT, null) != caseKey) return
    context.getSystemService(NotificationManager::class.java)?.cancel(ID)
    settings.edit().remove(CURRENT).apply()
  }

  @Synchronized
  fun clear(context: Context) {
    context.getSystemService(NotificationManager::class.java)?.cancel(ID)
    prefs(context).edit().clear().apply()
  }
}
