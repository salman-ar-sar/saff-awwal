package com.saffawwal.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.RelativeSizeSpan
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews

private const val ROOT = android.R.id.background
/** Large text is followed up to here. Beyond it the times would no longer fit. */
private const val MAX_FONT_SCALE = 1.3f
private const val PANEL_IN_LARGE = 136f
private const val BAR_IN_DAY = 54f

/** Text and colours are all in layouts: the launcher draws them, and picks light or dark itself. */
internal class WidgetViews(private val context: Context, private val kind: Kind, private val snapshot: Snapshot?, private val now: Long) {
  private val fontScale = context.resources.configuration.fontScale.coerceIn(0.85f, MAX_FONT_SCALE)
  private val entry = snapshot?.at(now)

  /** How the panel says the date: both calendars beside or below each other, or the Hijri date alone. */
  private enum class Dates { LINE, LINES, HIJRI }

  private val usualSizes = when (kind) {
    Kind.SLIM -> listOf(SizeF(180f, 40f))
    Kind.DAY -> listOf(SizeF(250f, 100f), SizeF(320f, 160f))
    else -> listOf(SizeF(110f, 100f), SizeF(250f, 150f), SizeF(250f, 280f))
  }

  fun forSizes(options: Bundle): RemoteViews {
    val minWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)
    val minHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      @Suppress("DEPRECATION") // the replacement needs Android 13
      val sizes = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES).orEmpty().distinct().take(8)
      // Before the launcher has said how large it is, it picks the best of these.
      return RemoteViews(sizes.ifEmpty { usualSizes }.associateWith { of(it.width, it.height) })
    }
    val maxWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minWidth)
    val maxHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minHeight)
    return RemoteViews(of(maxWidth.toFloat(), minHeight.toFloat()), of(minWidth.toFloat(), maxHeight.toFloat()))
  }

  private fun of(width: Float, height: Float): RemoteViews {
    val views = when {
      snapshot == null -> message(context.getString(R.string.saff_widget_add))
      entry == null -> message(snapshot.text.getValue("stale"))
      kind == Kind.SLIM -> views(R.layout.saff_widget_slim).also { bar(it, snapshot, entry, height - 8) }
      kind == Kind.DAY -> views(R.layout.saff_widget_day).also {
        bar(it, snapshot, entry, BAR_IN_DAY)
        columns(it, snapshot, entry, width - 16, height - BAR_IN_DAY - 22)
      }
      width >= 250 && height >= 280 -> views(R.layout.saff_widget_large).also {
        panel(it, snapshot, entry, PANEL_IN_LARGE, Dates.LINE)
        table(it, snapshot, entry, height - PANEL_IN_LARGE - 24)
      }
      width >= 250 && height >= 140 -> views(R.layout.saff_widget_wide).also {
        panel(it, snapshot, entry, height - 16, Dates.LINES)
        table(it, snapshot, entry, height - 20)
      }
      else -> views(R.layout.saff_widget_small).also { panel(it, snapshot, entry, height, Dates.HIJRI) }
    }
    if (snapshot != null) views.setInt(ROOT, "setLayoutDirection", if (snapshot.rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR)
    context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
      views.setOnClickPendingIntent(ROOT, PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE))
    }
    return views
  }

  private fun views(layout: Int) = RemoteViews(context.packageName, layout)

  private fun message(text: String) = views(R.layout.saff_widget_message).apply { text(R.id.saff_widget_message, text, 17f) }

  private fun RemoteViews.text(id: Int, text: CharSequence, dp: Float, scale: Float = fontScale) {
    setTextViewText(id, text)
    setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, dp * scale)
  }

  private fun RemoteViews.show(id: Int, shown: Boolean) = setViewVisibility(id, if (shown) View.VISIBLE else View.GONE)

  /** The next time, on the carpet. What there is no room for is left out from the bottom, never cut in half. */
  private fun panel(views: RemoteViews, snapshot: Snapshot, entry: Entry, height: Float, dates: Dates) {
    val guess = entry.next.estimated
    val room = height - 31 // the front row and the space around the text
    val tall = if (snapshot.rtl) 1.36f else 1f // a line of Arabic
    val lines = (if (guess) 51 else 34) * tall // the name, the countdown and the word "Estimate"
    val scale = minOf(fontScale, (room - 36) / lines).coerceAtLeast(0.8f)
    val short = room < 50 + (lines + 15 * tall) * scale
    var left = room - (if (short) 36 else 50) - lines * scale

    views.setContentDescription(R.id.saff_widget_spoken, "${entry.spoken}. ${snapshot.masjid}")
    views.text(R.id.saff_widget_label, entry.nextLabel, 15f, scale)
    val time = views(
      if (guess) { if (short) R.layout.saff_widget_time_estimate_short else R.layout.saff_widget_time_estimate }
      else if (short) R.layout.saff_widget_time_short else R.layout.saff_widget_time
    )
    time.setTextViewText(R.id.saff_widget_time, entry.next.withNote(0.36f)) // its size is fitted to the room there is
    if (guess) time.text(R.id.saff_widget_estimate, snapshot.text.getValue("estimate"), 12f, scale)
    views.removeAllViews(R.id.saff_widget_time_slot)
    views.addView(R.id.saff_widget_time_slot, time)

    countdown(views, snapshot, entry, 13 * scale)

    val iqama = entry.iqamaText?.takeIf { dates == Dates.HIJRI && !guess && left >= 33 * tall * scale }
    if (iqama != null) left -= 20 * tall * scale
    views.show(R.id.saff_widget_iqama, iqama != null && !entry.iqamaEstimated)
    views.show(R.id.saff_widget_iqama_estimate, iqama != null && entry.iqamaEstimated)
    if (iqama != null && entry.iqamaEstimated) {
      views.text(R.id.saff_widget_iqama_estimate_text, "$iqama ${snapshot.text["estimate"]}", 13f, scale)
    } else if (iqama != null) {
      views.text(R.id.saff_widget_iqama, iqama, 13f, scale)
    }

    val date = when (dates) {
      Dates.LINE -> listOf(entry.gregorian, entry.hijri).filter(String::isNotEmpty).joinToString("  ·  ")
      Dates.LINES -> if (left >= 30 * tall * scale) "${entry.gregorian}\n${entry.hijri}" else entry.hijri
      Dates.HIJRI -> entry.hijri
    }
    // That a prayer has no time matters more than the date, and more than the space around it.
    views.show(R.id.saff_widget_dates, left >= 13 * tall * scale || entry.skips != null)
    views.text(R.id.saff_widget_dates, entry.skips ?: date, 12f, scale)
    views.setInt(R.id.saff_widget_dates, "setMaxLines", if (left >= 28 * tall * scale) 2 else 1)
  }

  private fun countdown(views: RemoteViews, snapshot: Snapshot, entry: Entry, size: Float) {
    val base = SystemClock.elapsedRealtime() + entry.nextAt - now
    views.setChronometer(R.id.saff_widget_countdown, base, snapshot.text.getValue(if (entry.next.estimated) "inAbout" else "in"), true)
    views.setChronometerCountDown(R.id.saff_widget_countdown, true)
    // Without exact alarms the change can be minutes late, and the countdown would run on below zero.
    views.show(R.id.saff_widget_countdown, onTime(context))
    views.setTextViewTextSize(R.id.saff_widget_countdown, TypedValue.COMPLEX_UNIT_DIP, size)
  }

  /** The next time on one line, with what is left until it at the other end. */
  private fun bar(views: RemoteViews, snapshot: Snapshot, entry: Entry, height: Float) {
    val guess = entry.next.estimated
    // Lines of Arabic are taller.
    val scale = minOf(fontScale, (height - 4) / (if (snapshot.rtl) 50 else 44)).coerceAtLeast(0.7f)
    views.setContentDescription(R.id.saff_widget_spoken, "${entry.spoken}. ${snapshot.masjid}")
    views.text(R.id.saff_widget_label, listOfNotNull(entry.dayLabel, entry.nextLabel, snapshot.text["estimate"].takeIf { guess }).joinToString("  ·  "), 13f, scale)
    views.text(R.id.saff_widget_time, entry.next.withNote(0.5f), ((height - 26) * 0.5f).coerceIn(22f, 38f), scale)
    // On the carpet the colours are the same in light and dark, so they can be set from here.
    views.setTextColor(R.id.saff_widget_time, context.getColor(if (guess) R.color.saff_widget_on_carpet_estimate else R.color.saff_widget_on_carpet))
    views.show(R.id.saff_widget_time_dash, guess)
    countdown(views, snapshot, entry, (height * 0.22f).coerceIn(16f, 22f) * scale)
    views.text(R.id.saff_widget_dates, entry.skips ?: entry.hijri, 12f, scale)
    views.show(R.id.saff_widget_dates, (entry.skips ?: entry.hijri).isNotEmpty())
  }

  /** The day across the widget: a column for each prayer, its Adhan above its Iqama. */
  private fun columns(views: RemoteViews, snapshot: Snapshot, entry: Entry, width: Float, height: Float) {
    val day = snapshot.days.getOrNull(entry.day) ?: return
    val next = day.getOrNull(entry.row)
    val rows = day.filter { !it.minor }
    val times = rows.flatMap { listOfNotNull(it.adhan, it.iqama) }
    val estimated = times.any { it.estimated }
    val words = listOf(snapshot.text.getValue("adhan"), snapshot.text.getValue("iqama")) + listOfNotNull(snapshot.text["estimate"].takeIf { estimated })
    val most = minOf(height / 3 * 0.68f, 17f * fontScale)
    val heading = minOf(most, 12f * fontScale)
    // Widths of the system font: about 0.56 of its size for a letter, 0.58 for a digit in bold.
    val room = (width - 12 - words.maxOf { it.length } * 0.56f * heading) / rows.size - 4
    val size = minOf(most, room / (0.58f * times.maxOf { it.text.length + (it.note?.length?.plus(1) ?: 0) * 0.72f }))
    val name = minOf(size, 15f * fontScale, room / (0.56f * rows.maxOf { it.name.length }))

    views.removeAllViews(R.id.saff_widget_table)
    views.addView(R.id.saff_widget_table, views(R.layout.saff_widget_column_names).apply {
      show(R.id.saff_widget_estimate, estimated)
      text(R.id.saff_widget_cell, snapshot.text.getValue("estimate"), heading, 1f)
      text(R.id.saff_widget_adhan, snapshot.text.getValue("adhan"), heading, 1f)
      text(R.id.saff_widget_iqama_heading, snapshot.text.getValue("iqama"), heading, 1f)
    })
    for (row in rows) {
      views.addView(R.id.saff_widget_table, views(if (row === next) R.layout.saff_widget_column_next else R.layout.saff_widget_column).apply {
        setContentDescription(R.id.saff_widget_row, row.spoken)
        text(R.id.saff_widget_name, row.name, name, 1f)
        cell(R.id.saff_widget_adhan_slot, row.adhan, size / fontScale, R.layout.saff_widget_cell, R.layout.saff_widget_cell_estimate)
        cell(R.id.saff_widget_iqama_slot, row.iqama, size / fontScale, R.layout.saff_widget_cell_strong, R.layout.saff_widget_cell_strong_estimate)
      })
    }
  }

  private fun table(views: RemoteViews, snapshot: Snapshot, entry: Entry, height: Float) {
    val day = snapshot.days.getOrNull(entry.day) ?: return
    val next = day.getOrNull(entry.row)
    val estimated = day.any { it.adhan?.estimated == true || it.iqama?.estimated == true }
    val others = if (estimated) 2 else 1
    // Sunrise only where there is plenty of room.
    val rows = if (height / (day.size + others) >= 21 * fontScale) day else day.filter { !it.minor }
    // On a Friday there are more rows, so the text gives a little instead of the last row being cut off.
    val size = minOf(height / (rows.size + others) * 0.74f / fontScale, 15f)

    views.removeAllViews(R.id.saff_widget_table)
    views.addView(R.id.saff_widget_table, views(R.layout.saff_widget_heading).apply {
      text(R.id.saff_widget_name, entry.dayLabel ?: snapshot.masjid, size - 1)
      text(R.id.saff_widget_adhan, snapshot.text.getValue("adhan"), size - 1)
      text(R.id.saff_widget_iqama_heading, snapshot.text.getValue("iqama"), size - 1)
    })
    for (row in rows) {
      views.addView(R.id.saff_widget_table, views(if (row === next) R.layout.saff_widget_row_next else R.layout.saff_widget_row).apply {
        setContentDescription(R.id.saff_widget_row, row.spoken)
        text(R.id.saff_widget_name, row.name, size)
        cell(R.id.saff_widget_adhan_slot, row.adhan, size, R.layout.saff_widget_cell, R.layout.saff_widget_cell_estimate)
        cell(R.id.saff_widget_iqama_slot, row.iqama, size, R.layout.saff_widget_cell_strong, R.layout.saff_widget_cell_strong_estimate)
      })
    }
    if (estimated) views.addView(R.id.saff_widget_table, views(R.layout.saff_widget_key).apply {
      text(R.id.saff_widget_cell, snapshot.text.getValue("estimate"), size - 1)
    })
  }

  private fun RemoteViews.cell(slot: Int, time: Time?, size: Float, layout: Int, estimateLayout: Int) {
    removeAllViews(slot)
    if (time == null) return
    addView(slot, views(if (time.estimated) estimateLayout else layout).apply { text(R.id.saff_widget_cell, time.withNote(0.72f), size) })
  }

  /** "12:20 AM", with the AM small. */
  private fun Time.withNote(scale: Float): CharSequence {
    if (note == null) return text
    val both = SpannableStringBuilder(text).append(" ").append(note)
    both.setSpan(RelativeSizeSpan(scale), text.length, both.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
    return both
  }
}
