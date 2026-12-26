package com.saffawwal.clockchanges

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import expo.modules.interfaces.taskManager.TaskConsumer
import expo.modules.interfaces.taskManager.TaskConsumerInterface
import expo.modules.interfaces.taskManager.TaskInterface
import expo.modules.interfaces.taskManager.TaskManagerUtilsInterface
import expo.modules.interfaces.taskManager.TaskServiceProviderHelper

private const val JOB_ID = 73_020_026
private const val EVERY_MS = 12 * 60 * 60 * 1000L

/**
 * Runs the JavaScript task twice a day. expo-background-task cannot do this here: it insists on a network connection,
 * and on Android 14 and later that needs a permission the release build removes.
 */
class TopUpConsumer(context: Context?, utils: TaskManagerUtilsInterface?) : TaskConsumer(context, utils), TaskConsumerInterface {
  private var task: TaskInterface? = null

  override fun taskType() = "saff-top-up"

  override fun didRegister(task: TaskInterface) {
    this.task = task
    val app = context?.applicationContext ?: return
    val jobs = app.getSystemService(JobScheduler::class.java)
    // Registered again at every start. Replacing the job would put off its next run each time.
    if (jobs.getPendingJob(JOB_ID) != null) return
    jobs.schedule(
      JobInfo.Builder(JOB_ID, ComponentName(app, TopUpJobService::class.java)).setPeriodic(EVERY_MS).setPersisted(true).build()
    )
  }

  override fun didUnregister() {
    task = null
    context?.getSystemService(JobScheduler::class.java)?.cancel(JOB_ID)
  }

  fun run(done: () -> Unit) {
    val task = task ?: return done()
    taskManagerUtils.executeTask(task, null) { done() }
  }
}

class TopUpJobService : JobService() {
  override fun onStartJob(params: JobParameters): Boolean {
    val consumer = TaskServiceProviderHelper.getTaskServiceImpl(applicationContext)
      ?.getTaskConsumers(packageName)
      ?.filterIsInstance<TopUpConsumer>()
      ?.firstOrNull()
      ?: return false
    rearm(this) { consumer.run { jobFinished(params, false) } }
    return true
  }

  /** The next period comes anyway. */
  override fun onStopJob(params: JobParameters) = false
}
