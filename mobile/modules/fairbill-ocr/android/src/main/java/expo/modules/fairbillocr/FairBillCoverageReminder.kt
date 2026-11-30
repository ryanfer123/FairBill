package expo.modules.fairbillocr

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CHANNEL = "fairbill_coverage_follow_up"
private const val NOTIFICATION_ID = 84161
private const val DUE = "due"

private fun preferences(context: Context) =
  context.getSharedPreferences("fairbill_coverage_reminder", Context.MODE_PRIVATE)

private fun alarmIntent(context: Context, time: Long = 0L) =
  Intent(context, FairBillCoverageReminderReceiver::class.java).putExtra(DUE, time)

private fun cancelReminder(context: Context) {
  val alarm = PendingIntent.getBroadcast(
    context, NOTIFICATION_ID, alarmIntent(context), PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
  )
  if (alarm != null) context.getSystemService(AlarmManager::class.java)?.cancel(alarm)
  preferences(context).edit().remove(DUE).apply()
  context.getSystemService(NotificationManager::class.java)?.cancel(NOTIFICATION_ID)
}

class FairBillCoverageReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val time = intent.getLongExtra(DUE, 0)
    if (time <= 0 || preferences(context).getLong(DUE, 0) != time) return
    preferences(context).edit().remove(DUE).apply()
    if (Build.VERSION.SDK_INT >= 33 &&
      context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) return

    val notifications = context.getSystemService(NotificationManager::class.java) ?: return
    if (!notifications.areNotificationsEnabled()) return
    if (Build.VERSION.SDK_INT >= 26) {
      notifications.createNotificationChannel(NotificationChannel(CHANNEL, "Coverage reminders", NotificationManager.IMPORTANCE_DEFAULT))
    }
    val openApp = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
      PendingIntent.getActivity(context, NOTIFICATION_ID, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, CHANNEL) else Notification.Builder(context)
    val notification = builder.setSmallIcon(R.drawable.fairbill_notification)
      .setContentTitle("FairBill reminder")
      .setContentText("Review your next step when you have a moment.")
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .setContentIntent(openApp)
      .setAutoCancel(true)
      .build()
    notifications.notify(NOTIFICATION_ID, notification)
  }
}

class FairBillCoverageReminder : Module() {
  override fun definition() = ModuleDefinition {
    Name("FairBillCoverageReminder")

    AsyncFunction("schedule") { timestamp: Double ->
      val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
      val now = System.currentTimeMillis()
      require(timestamp.isFinite() && timestamp.toLong() in (now + 1000)..(now + 48 * 60 * 60 * 1000L))
      val manager = context.getSystemService(NotificationManager::class.java) ?: return@AsyncFunction false
      if (!manager.areNotificationsEnabled()) return@AsyncFunction false
      if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL)?.importance == NotificationManager.IMPORTANCE_NONE) {
        return@AsyncFunction false
      }
      val alarms = context.getSystemService(AlarmManager::class.java) ?: return@AsyncFunction false
      val time = timestamp.toLong()
      val alarm = PendingIntent.getBroadcast(
        context, NOTIFICATION_ID, alarmIntent(context, time), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      preferences(context).edit().putLong(DUE, time).apply()
      try {
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, alarm)
      } catch (failure: Exception) {
        cancelReminder(context)
        throw failure
      }
      true
    }

    AsyncFunction("read") {
      val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
      val alarm = PendingIntent.getBroadcast(
        context, NOTIFICATION_ID, alarmIntent(context), PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
      )
      if (alarm == null) preferences(context).edit().remove(DUE).apply()
      preferences(context).getLong(DUE, 0).takeIf { it > 0 }?.toDouble()
    }

    AsyncFunction("cancel") {
      val context = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
      cancelReminder(context)
    }
  }
}
