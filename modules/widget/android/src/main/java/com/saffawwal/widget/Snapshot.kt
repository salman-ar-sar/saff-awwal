package com.saffawwal.widget

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

internal class Time(val text: String, val note: String?, val estimated: Boolean)

internal class Row(val name: String, val adhan: Time?, val iqama: Time?, val minor: Boolean, val spoken: String)

internal class Entry(
  val from: Long, val gregorian: String, val hijri: String, val nextLabel: String, val nextAt: Long, val next: Time,
  val iqamaText: String?, val iqamaEstimated: Boolean, val skips: String?, val day: Int, val row: Int, val dayLabel: String?, val spoken: String
)

/** WidgetSnapshot in src/core/types.ts. Everything here is ready to show. Nothing is worked out on this side. */
internal class Snapshot(
  val masjid: String, val rtl: Boolean, val staleAfter: Long, val text: Map<String, String>, val entries: List<Entry>, val days: List<List<Row>>
) {
  /** Null when nothing is known for this moment. */
  fun at(now: Long): Entry? = if (now >= staleAfter) null else entries.lastOrNull { it.from <= now }

  /** The next moment the widget has to look different. */
  fun changeAfter(now: Long): Long? = (entries.map { it.from } + staleAfter).filter { it > now }.minOrNull()

  companion object {
    private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "widget.json"))

    /** Kept as a file so that it is there after a restart, before the app is opened. Null: there is no masjid. */
    fun save(context: Context, json: String?) {
      val file = file(context)
      if (json == null) return file.delete()
      val out = file.startWrite()
      try {
        out.write(json.toByteArray())
        file.finishWrite(out)
      } catch (error: Exception) {
        file.failWrite(out)
        throw error
      }
    }

    fun saved(context: Context): Snapshot? = try {
      JSONObject(String(file(context).readFully())).takeIf { it.getInt("v") == 1 }?.let(::read)
    } catch (_: Exception) {
      null
    }

    private fun read(json: JSONObject): Snapshot {
      val words = json.getJSONObject("text")
      return Snapshot(
        masjid = json.getString("masjid"), rtl = json.getBoolean("rtl"), staleAfter = json.getLong("staleAfter"),
        text = words.keys().asSequence().associateWith(words::getString),
        entries = json.getJSONArray("entries").objects().map { e ->
          Entry(
            from = e.getLong("from"), gregorian = e.getString("gregorian"), hijri = e.getString("hijri"),
            nextLabel = e.getString("nextLabel"), nextAt = e.getLong("nextAt"),
            next = Time(e.getString("nextTimeText"), e.text("nextNote"), e.getBoolean("nextEstimated")),
            iqamaText = e.text("iqamaText"), iqamaEstimated = e.getBoolean("iqamaEstimated"), skips = e.text("skips"),
            day = e.getInt("day"), row = e.getInt("row"), dayLabel = e.text("dayLabel"), spoken = e.getString("spoken")
          )
        },
        days = json.getJSONArray("days").let { days ->
          List(days.length()) { i ->
            days.getJSONArray(i).objects().map { r ->
              Row(r.getString("name"), r.time("adhan"), r.time("iqama"), r.getBoolean("minor"), r.getString("spoken"))
            }
          }
        }
      )
    }

    private fun JSONArray.objects() = List(length(), ::getJSONObject)

    /** optString gives the word "null" for a null. */
    private fun JSONObject.text(key: String) = if (isNull(key)) null else getString(key)

    private fun JSONObject.time(key: String) =
      optJSONObject(key)?.let { Time(it.getString("text"), it.text("note"), it.getBoolean("estimated")) }
  }
}
