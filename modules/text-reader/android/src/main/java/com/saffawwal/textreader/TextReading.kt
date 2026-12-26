package com.saffawwal.textreader

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.File
import java.util.concurrent.ExecutionException
import kotlin.math.max
import kotlin.math.roundToInt

/** Enough for small print on a whole page, without holding a 50-megapixel photo in memory. */
private const val READ_SIDE = 4096
private const val GREY_WIDTH = 32
private const val GREY_HEIGHT = 24

/** ML Kit and nothing else, so the test on an emulator runs the very same code. Not for the main thread. */
internal class TextReading : AutoCloseable {
  private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

  override fun close() = recognizer.close()

  fun words(image: Bitmap): List<Map<String, Any>> = elements(image).mapNotNull { element ->
    // Clockwise from the top left of the text, as on the iPhone.
    val corners = element.cornerPoints?.takeIf { it.size == 4 } ?: return@mapNotNull null
    mapOf(
      "text" to element.text,
      "confidence" to element.confidence.toDouble(),
      "quad" to corners.map { mapOf("x" to it.x.toDouble() / image.width, "y" to it.y.toDouble() / image.height) },
    )
  }

  /** One crop, enlarged, which reads cells the whole page missed. `grey` is the crop as 32 by 24 brightness values, row by row. */
  fun cell(image: Bitmap, box: Map<String, Double>): Map<String, Any>? {
    val (x, y) = (box["x"] ?: 0.0) * image.width to (box["y"] ?: 0.0) * image.height
    val area = Rect(
      x.toInt(), y.toInt(),
      (x + (box["w"] ?: 0.0) * image.width).roundToInt(), (y + (box["h"] ?: 0.0) * image.height).roundToInt(),
    )
    if (!area.intersect(0, 0, image.width, image.height) || area.width() < 4 || area.height() < 4) return null
    val scale = max(1f, 96f / area.height())
    val margin = 32
    val (width, height) = (area.width() * scale).roundToInt() to (area.height() * scale).roundToInt()
    val smooth = Paint(Paint.FILTER_BITMAP_FLAG)
    val padded = Bitmap.createBitmap(width + margin * 2, height + margin * 2, Bitmap.Config.ARGB_8888)
    Canvas(padded).apply {
      // Stretched underneath, the crop gives the margin its own background: a white frame round a dark cell reads as a character.
      drawBitmap(image, area, Rect(0, 0, padded.width, padded.height), smooth)
      drawBitmap(image, area, Rect(margin, margin, margin + width, margin + height), smooth)
    }
    val found = elements(padded)
    val grey = grey(image, area)
    padded.recycle()
    return mapOf(
      "text" to found.joinToString(" ") { it.text },
      "confidence" to (found.minOfOrNull { it.confidence } ?: 0f).toDouble(),
      "grey" to grey,
    )
  }

  private fun elements(image: Bitmap): List<Text.Element> = try {
    Tasks.await(recognizer.process(InputImage.fromBitmap(image, 0))).textBlocks.flatMap { block -> block.lines.flatMap { it.elements } }
  } catch (error: ExecutionException) {
    throw error.cause ?: error
  }

  /** The mean of every pixel that falls into a cell: plain scaling skips pixels, and with them thin strokes. */
  private fun grey(image: Bitmap, area: Rect): List<Int> {
    val pixels = IntArray(area.width() * area.height())
    image.getPixels(pixels, 0, area.width(), area.left, area.top, area.width(), area.height())
    return List(GREY_WIDTH * GREY_HEIGHT) { i ->
      val (column, row) = i % GREY_WIDTH to i / GREY_WIDTH
      val (left, top) = column * area.width() / GREY_WIDTH to row * area.height() / GREY_HEIGHT
      val right = max(left + 1, (column + 1) * area.width() / GREY_WIDTH)
      val bottom = max(top + 1, (row + 1) * area.height() / GREY_HEIGHT)
      var sum = 0L
      for (py in top until bottom) for (px in left until right) {
        val c = pixels[py * area.width() + px]
        sum += (Color.red(c) * 299 + Color.green(c) * 587 + Color.blue(c) * 114) / 1000
      }
      (sum / ((right - left) * (bottom - top))).toInt()
    }
  }

  companion object {
    /** ImageDecoder turns the photo the way it was taken. */
    fun open(context: Context, uri: String): Bitmap {
      val parsed = Uri.parse(uri)
      val path = parsed.path
      val source = if (parsed.scheme == "file" && path != null) {
        ImageDecoder.createSource(File(path))
      } else {
        ImageDecoder.createSource(context.contentResolver, parsed)
      }
      val bitmap = ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        val longest = max(info.size.width, info.size.height)
        if (longest > READ_SIDE) {
          val by = READ_SIDE.toDouble() / longest
          decoder.setTargetSize(max(1, (info.size.width * by).toInt()), max(1, (info.size.height * by).toInt()))
        }
      }
      return if (bitmap.config == Bitmap.Config.ARGB_8888) bitmap else bitmap.copy(Bitmap.Config.ARGB_8888, false)
    }
  }
}
