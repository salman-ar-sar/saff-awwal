package com.saffawwal.clockchanges

import expo.modules.interfaces.taskManager.TaskManagerInterface
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ClockChangesModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("ClockChanges")

    /** Resolves once every alarm is set again, so nothing cancelled afterwards can come back. */
    AsyncFunction("rearm") { promise: Promise ->
      rearm(context) { promise.resolve(null) }
    }

    /** Known before the first screen is drawn. See ReminderTap. */
    Function("openedFromReminder") { ReminderTap.broughtAppForward }

    AsyncFunction("registerTopUp") { taskName: String ->
      val tasks = appContext.legacyModule<TaskManagerInterface>() ?: throw IllegalStateException("expo-task-manager is missing")
      tasks.registerTask(taskName, TopUpConsumer::class.java, emptyMap<String, Any>())
    }
  }
}
