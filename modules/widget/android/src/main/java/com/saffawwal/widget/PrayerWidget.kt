package com.saffawwal.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle

private const val NEXT = "com.saffawwal.widget.NEXT"
/** The shortest window Android 12 and later accept. */
private const val WINDOW_MS = 10 * 60 * 1000L

/** Each is an entry of its own in the phone's list of widgets. All of them show the same snapshot. */
internal enum class Kind(val provider: Class<out AppWidgetProvider>) {
  NEXT(PrayerWidget::class.java), DAY(DayWidget::class.java), SLIM(SlimWidget::class.java), TABLE(TableWidget::class.java);

  fun component(context: Context) = ComponentName(context, provider)
}

class PrayerWidget : SaffWidget()
class DayWidget : SaffWidget()
class SlimWidget : SaffWidget()
class TableWidget : SaffWidget()

abstract class SaffWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = refreshWidgets(context)

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = refreshWidgets(context)

  override fun onDisabled(context: Context) = refreshWidgets(context)
}

/** The next time has come, or something the widget was set by has changed. */
class WidgetChangeReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = refreshWidgets(context)
}

/** Draws every widget as it should be now and asks to be woken for the next change. */
internal fun refreshWidgets(context: Context) {
  val manager = AppWidgetManager.getInstance(context) ?: return
  val ids = Kind.entries.associateWith { manager.getAppWidgetIds(it.component(context)) }
  val snapshot = if (ids.values.all { it.isEmpty() }) null else Snapshot.saved(context)
  val now = System.currentTimeMillis()
  for ((kind, own) in ids) for (id in own) {
    manager.updateAppWidget(id, WidgetViews(context, kind, snapshot, now).forSizes(manager.getAppWidgetOptions(id)))
  }
  setAlarm(context, snapshot?.changeAfter(now))
}

/** Whether the phone lets the widget change at the minute. The user can switch it off. */
internal fun onTime(context: Context): Boolean =
  Build.VERSION.SDK_INT < Build.VERSION_CODES.S || context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

private fun setAlarm(context: Context, at: Long?) {
  val alarms = context.getSystemService(AlarmManager::class.java)
  val intent = PendingIntent.getBroadcast(
    context, 0, Intent(context, WidgetChangeReceiver::class.java).setAction(NEXT), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
  )
  if (at == null) return alarms.cancel(intent)
  // RTC and not RTC_WAKEUP: nobody sees the widget while the phone sleeps, and a late alarm is delivered as it wakes.
  try {
    if (onTime(context)) return alarms.setExact(AlarmManager.RTC, at, intent)
  } catch (_: SecurityException) {
    // Switched off between the question and the alarm.
  }
  alarms.setWindow(AlarmManager.RTC, at, WINDOW_MS, intent)
}
