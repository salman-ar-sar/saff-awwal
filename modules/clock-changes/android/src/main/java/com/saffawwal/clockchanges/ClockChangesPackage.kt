package com.saffawwal.clockchanges

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Bundle
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import expo.modules.notifications.service.NotificationForwarderActivity

/** Found by Expo through its name. */
class ClockChangesPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context) = listOf(
    object : ApplicationLifecycleListener {
      override fun onCreate(application: Application) = application.registerActivityLifecycleCallbacks(ReminderTap)
    }
  )
}

/**
 * Whether a tap on a reminder brought the app to the front. expo-notifications tells the app of a tap by broadcast, and
 * nothing promises that this arrives before the first screen is drawn. But every tap goes through its forwarding
 * activity, in this process, before the app's own screen is even asked for.
 */
internal object ReminderTap : Application.ActivityLifecycleCallbacks {
  @Volatile
  var broughtAppForward = false
    private set

  override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
    if (activity is NotificationForwarderActivity) broughtAppForward = true
  }

  /** The user has left the app, so the next start is a new one. */
  override fun onActivityStopped(activity: Activity) {
    if (activity !is NotificationForwarderActivity && !activity.isChangingConfigurations) broughtAppForward = false
  }

  override fun onActivityStarted(activity: Activity) = Unit
  override fun onActivityResumed(activity: Activity) = Unit
  override fun onActivityPaused(activity: Activity) = Unit
  override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
  override fun onActivityDestroyed(activity: Activity) = Unit
}
