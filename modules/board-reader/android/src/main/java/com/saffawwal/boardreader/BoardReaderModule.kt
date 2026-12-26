package com.saffawwal.boardreader

import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

/** Enough for digits far from the camera, without holding a 50-megapixel photo in memory. */
private const val READ_SIDE = 4096
private const val KEEP_SIDE = 2000

/** Nothing here touches the network. The only file written is the copy of the photo the user is about to check. */
class BoardReaderModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BoardReader")

    // Async functions run off the main thread.
    AsyncFunction("read") { uri: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      try {
        val parsed = Uri.parse(uri)
        val path = parsed.path
        val source = if (parsed.scheme == "file" && path != null) {
          ImageDecoder.createSource(File(path))
        } else {
          ImageDecoder.createSource(context.contentResolver, parsed)
        }
        val image = upright(source)
        val json = readBoard(image) ?: throw UnreadablePhotoException(null)
        val kept = shrink(image, KEEP_SIDE)
        // Only the pixels: where and when the photo was taken is left behind.
        val photo = File(context.cacheDir, "board-${UUID.randomUUID()}.jpg")
        photo.outputStream().use {
          if (!kept.compress(Bitmap.CompressFormat.JPEG, 80, it)) throw UnreadablePhotoException(null)
        }
        mapOf("json" to json, "photo" to Uri.fromFile(photo).toString(), "width" to kept.width, "height" to kept.height)
      } catch (error: java.io.IOException) {
        throw UnreadablePhotoException(error)
      }
    }
  }

  /**
   * ImageDecoder turns the photo the way it was taken. Its colours are left as stored: turning Display P3 into sRGB
   * clips the lit reds and ruins small boards.
   */
  private fun upright(source: ImageDecoder.Source): Bitmap {
    val bitmap = ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      val longest = maxOf(info.size.width, info.size.height)
      if (longest > READ_SIDE) {
        val by = READ_SIDE.toDouble() / longest
        decoder.setTargetSize(maxOf(1, (info.size.width * by).toInt()), maxOf(1, (info.size.height * by).toInt()))
      }
    }
    return if (bitmap.config == Bitmap.Config.ARGB_8888) bitmap else bitmap.copy(Bitmap.Config.ARGB_8888, false)
  }

  private fun shrink(image: Bitmap, side: Int): Bitmap {
    val longest = maxOf(image.width, image.height)
    if (longest <= side) return image
    val by = side.toDouble() / longest
    return Bitmap.createScaledBitmap(image, maxOf(1, (image.width * by).toInt()), maxOf(1, (image.height * by).toInt()), true)
  }

  private external fun readBoard(bitmap: Bitmap): String?

  private companion object {
    init {
      System.loadLibrary("boardreader")
    }
  }
}

internal class UnreadablePhotoException(cause: Throwable?) : CodedException("The photo could not be opened", cause)
