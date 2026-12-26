package com.saffawwal.clockchanges

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import expo.modules.notifications.service.delegates.ExpoSchedulingDelegate
import kotlin.concurrent.thread

/**
 * Sets every alarm again from expo-notifications' own saved list, as that package does after a restart. Needed because
 * Android drops alarms on a force stop and when "Alarms & reminders" is switched off, while that list still says they
 * are set. Called directly, not by broadcast: Android gives an app one broadcast at a time, so ExactAlarmReceiver would
 * wait for itself until Android closed the app.
 */
internal fun rearm(context: Context, done: () -> Unit) {
  val app = context.applicationContext
  thread(name = "saff-rearm") {
    try {
      ExpoSchedulingDelegate(app).setupScheduledNotifications()
    } catch (error: Exception) {
      Log.w("ClockChanges", "Reminders could not be set again", error)
    } finally {
      done()
    }
  }
}

/** Sent when the user allows exact alarms. Alarms already set stay inexact until they are set again. */
class ExactAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val pending = goAsync()
    rearm(context) { pending.finish() }
  }
}
