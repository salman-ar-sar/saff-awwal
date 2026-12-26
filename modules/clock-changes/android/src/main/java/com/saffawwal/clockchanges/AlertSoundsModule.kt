package com.saffawwal.clockchanges

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ContentValues
import android.content.Context
import android.media.AudioAttributes
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * A channel's sound is played by another app (System UI), which cannot read our files. So a picked sound is copied into
 * the phone's shared Notifications folder: its address stays readable after a restart, and Android 10 and later need no
 * permission for a file the app adds itself.
 */
class AlertSoundsModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AlertSounds")

    AsyncFunction("importSound") { source: String, name: String, maxMs: Int ->
      val uri = Uri.parse(source)
      val (durationMs, mime) = inspect(uri)
      if (durationMs > maxMs) throw SoundTooLongException()
      mapOf("fileName" to copy(uri, name, mime).toString(), "durationMs" to durationMs)
    }

    AsyncFunction("soundExists") { fileName: String ->
      try {
        context.contentResolver.openFileDescriptor(Uri.parse(fileName), "r")?.use { true } ?: false
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("removeSound") { fileName: String ->
      try {
        context.contentResolver.delete(Uri.parse(fileName), null, null) > 0
      } catch (_: SecurityException) {
        false // added by an earlier install, so no longer ours to delete
      }
    }

    /** expo-notifications can only give a channel a sound built into the app. */
    AsyncFunction("createChannel") { id: String, name: String, fileName: String, vibrate: Boolean ->
      val channel = NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH)
      channel.setSound(
        Uri.parse(fileName),
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_NOTIFICATION)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      )
      channel.enableVibration(vibrate)
      (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
    }
  }

  private fun inspect(uri: Uri): Pair<Int, String> {
    val reader = MediaMetadataRetriever()
    try {
      reader.setDataSource(context, uri)
      val audio = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO)
      val length = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toIntOrNull()
      val mime = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE)
      if (audio != "yes" || length == null || length <= 0 || mime?.startsWith("audio/") != true) throw SoundUnreadableException(null)
      return length to mime
    } catch (error: RuntimeException) {
      throw error as? CodedException ?: SoundUnreadableException(error)
    } finally {
      reader.release()
    }
  }

  private fun copy(from: Uri, name: String, mime: String): Uri {
    val resolver = context.contentResolver
    val target = resolver.insert(
      MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY),
      ContentValues().apply {
        put(MediaStore.Audio.Media.DISPLAY_NAME, name)
        put(MediaStore.Audio.Media.MIME_TYPE, mime)
        put(MediaStore.Audio.Media.RELATIVE_PATH, "${Environment.DIRECTORY_NOTIFICATIONS}/Saff Awwal")
        put(MediaStore.Audio.Media.IS_NOTIFICATION, 1)
        put(MediaStore.Audio.Media.IS_PENDING, 1)
      }
    ) ?: throw SoundCopyException(null)
    try {
      val input = resolver.openInputStream(from) ?: throw SoundCopyException(null)
      val output = resolver.openOutputStream(target) ?: throw SoundCopyException(null)
      input.use { source -> output.use { source.copyTo(it) } }
      resolver.update(target, ContentValues().apply { put(MediaStore.Audio.Media.IS_PENDING, 0) }, null, null)
      return target
    } catch (error: Exception) {
      resolver.delete(target, null, null)
      throw error as? CodedException ?: SoundCopyException(error)
    }
  }
}

// The codes are ERR_SOUND_TOO_LONG, ERR_SOUND_UNREADABLE and ERR_SOUND_COPY, the same as on iOS.
class SoundTooLongException : CodedException("The sound is too long")
class SoundUnreadableException(cause: Throwable?) : CodedException("Not a sound this phone can play", cause)
class SoundCopyException(cause: Throwable?) : CodedException("The sound could not be copied", cause)
