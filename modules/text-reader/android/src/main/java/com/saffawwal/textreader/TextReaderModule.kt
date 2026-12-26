package com.saffawwal.textreader

import android.graphics.Bitmap
import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException
import java.util.UUID

/** Nothing here touches the network. The only file written is the copy of the photo the user is about to check. */
class TextReaderModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("TextReader")

    // Arabic digits are not supported yet: ML Kit has no model for them.
    Constant("digits") { listOf("latin") }

    // Async functions run off the main thread.
    AsyncFunction("read") { uri: String ->
      val image = open(uri)
      val tokens = TextReading().use { it.words(image) }
      // Only the pixels: where and when the photo was taken is left behind. Full size, so small print can be read again.
      val photo = File(context.cacheDir, "text-${UUID.randomUUID()}.jpg")
      photo.outputStream().use {
        if (!image.compress(Bitmap.CompressFormat.JPEG, 85, it)) throw UnreadablePhotoException(null)
      }
      mapOf("tokens" to tokens, "width" to image.width, "height" to image.height, "photo" to Uri.fromFile(photo).toString(), "digits" to "latin")
    }

    AsyncFunction("readCells") { photo: String, boxes: List<Map<String, Double>>, digits: String ->
      if (digits != "latin") throw UnsupportedDigitsException()
      val image = open(photo)
      TextReading().use { reading -> boxes.map { reading.cell(image, it) } }
    }
  }

  private fun open(uri: String): Bitmap = try {
    TextReading.open(context, uri)
  } catch (error: IOException) {
    throw UnreadablePhotoException(error)
  }
}

internal class UnreadablePhotoException(cause: Throwable?) : CodedException("The photo could not be opened", cause)
internal class UnsupportedDigitsException : CodedException("Arabic digits are not supported on Android yet")
