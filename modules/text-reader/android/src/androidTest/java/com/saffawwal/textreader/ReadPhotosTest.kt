package com.saffawwal.textreader

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/**
 * Reads every <name>.jpg in the app's external files folder and writes <name>.tokens.json beside it. Where
 * <name>.boxes.json exists, it reads those cells into <name>.cells.json. docs/MONTHLY-TIMETABLES.md has the steps.
 */
@RunWith(AndroidJUnit4::class)
class ReadPhotosTest {
  @Test
  fun readPhotos() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val folder = context.getExternalFilesDir("monthly")!!
    val photos = folder.listFiles { file -> file.extension == "jpg" }.orEmpty()
    assertTrue("No photos in $folder", photos.isNotEmpty())
    TextReading().use { reading ->
      for (photo in photos) {
        val image = TextReading.open(context, "file://${photo.path}")
        val tokens = mapOf("tokens" to reading.words(image), "width" to image.width, "height" to image.height)
        File(folder, "${photo.nameWithoutExtension}.tokens.json").writeText(JSONObject(tokens).toString())
        val boxes = File(folder, "${photo.nameWithoutExtension}.boxes.json")
        if (!boxes.exists()) continue
        val list = JSONArray(boxes.readText())
        val cells = List(list.length()) { n ->
          val box = list.getJSONObject(n)
          reading.cell(image, listOf("x", "y", "w", "h").associateWith(box::getDouble))
        }
        File(folder, "${photo.nameWithoutExtension}.cells.json").writeText(JSONArray(cells.map { it?.let(::JSONObject) }).toString())
      }
    }
  }
}
