package com.saffawwal.clockchanges

import android.content.ContentValues
import android.provider.MediaStore
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Puts a file in the phone's Downloads folder. Android 10 and later need no permission for a file the app adds itself,
 * and its folder picker refuses Downloads. A name already taken gets a number.
 */
class DownloadsModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("Downloads")

    AsyncFunction("save") { name: String, mime: String, text: String ->
      val resolver = context.contentResolver
      val file = resolver.insert(
        MediaStore.Downloads.EXTERNAL_CONTENT_URI,
        ContentValues().apply {
          put(MediaStore.Downloads.DISPLAY_NAME, name)
          put(MediaStore.Downloads.MIME_TYPE, mime)
          put(MediaStore.Downloads.IS_PENDING, 1)
        }
      ) ?: throw DownloadException(null)
      try {
        (resolver.openOutputStream(file) ?: throw DownloadException(null)).use { it.write(text.toByteArray()) }
        resolver.update(file, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
      } catch (error: Exception) {
        resolver.delete(file, null, null)
        throw error as? CodedException ?: DownloadException(error)
      }
      null
    }
  }
}

class DownloadException(cause: Throwable?) : CodedException("The file could not be saved", cause)
