import SwiftUI
import WidgetKit

/// Every prayer across the widget, under the next time and what is left until it.
struct DayColumnsView: View {
  let content: Moment.Content
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    if case .next(let snapshot, let entry) = content, snapshot.days.indices.contains(entry.day) {
      VStack(spacing: 6) {
        Bar(snapshot: snapshot, entry: entry).onCarpet(palette).frame(height: 56)
        DayColumns(rows: snapshot.days[entry.day].filter { !$0.minor }, next: snapshot.days[entry.day][safe: entry.row], words: snapshot.text)
      }
      .padding(8)
      .backdrop { palette.surface }
    } else {
      CarpetPanel(content: content, inset: 16, dates: false).backdrop { palette.carpet }
    }
  }
}

/// The next time above the whole day, sunrise included.
struct DayTableView: View {
  let content: Moment.Content
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    if case .next(let snapshot, let entry) = content, snapshot.days.indices.contains(entry.day) {
      VStack(spacing: 8) {
        CarpetPanel(content: content, inset: 14, dates: true).onCarpet(palette).frame(height: 146)
        DayTable(rows: snapshot.days[entry.day], next: snapshot.days[entry.day][safe: entry.row], label: entry.dayLabel ?? snapshot.masjid, words: snapshot.text)
      }
      .padding(8)
      .backdrop { palette.surface }
    } else {
      CarpetPanel(content: content, inset: 16, dates: false).backdrop { palette.carpet }
    }
  }
}

/// The next time at one end, how long is left at the other.
private struct Bar: View {
  let snapshot: Snapshot
  let entry: Snapshot.Entry
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let tone = entry.nextEstimated ? palette.onCarpetEstimate : palette.onCarpet
    let label = [entry.dayLabel, entry.nextLabel, entry.nextEstimated ? snapshot.text.estimate : nil].compactMap { $0 }.joined(separator: "  ·  ")
    HStack(spacing: 10) {
      VStack(alignment: .leading, spacing: 0) {
        Text(verbatim: label).font(.footnote.weight(.semibold)).foregroundColor(palette.onCarpet)
        HStack(alignment: .firstTextBaseline, spacing: 3) {
          Text(verbatim: entry.nextTimeText).font(.system(size: 27, weight: .semibold)).monospacedDigit().tracking(-0.5)
          if let note = entry.nextNote { Text(verbatim: note).font(.caption.weight(.semibold)) }
        }
        .foregroundColor(tone)
        .overlay(alignment: .bottom) { if entry.nextEstimated { Dashes(color: tone) } }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(Text(verbatim: "\(entry.spoken). \(snapshot.masjid)"))
      VStack(alignment: .trailing, spacing: 2) {
        Countdown(entry: entry, words: snapshot.text, alignment: .trailing).font(.callout.weight(.semibold)).foregroundColor(palette.onCarpet)
        Text(verbatim: entry.skips ?? entry.hijri).font(.caption).foregroundColor(palette.onCarpetSoft)
      }
      .frame(maxWidth: .infinity, alignment: .trailing)
    }
    .lineLimit(1)
    .minimumScaleFactor(0.7)
    .padding(.horizontal, 12)
    .frame(maxHeight: .infinity)
    .dynamicTypeSize(...DynamicTypeSize.large)
  }
}

private struct DayColumns: View {
  let rows: [Snapshot.Row]
  let next: Snapshot.Row?
  let words: Snapshot.Words
  @Environment(\.colorScheme) private var scheme
  @Environment(\.widgetRenderingMode) private var mode
  @ScaledMetric(relativeTo: .footnote) private var wanted: CGFloat = 14

  var body: some View {
    let palette = Palette.of(scheme)
    let times = rows.flatMap { [$0.adhan, $0.iqama].compactMap { $0 } }
    let estimated = times.contains { $0.estimated }
    let headings = [words.adhan, words.iqama] + (estimated ? [words.estimate] : [])
    let longest = CGFloat(times.map { $0.text.count + ($0.note.map { $0.count + 1 } ?? 0) }.max() ?? 5)
    GeometryReader { box in
      let height = box.size.height / 3
      let heading = min(wanted - 2, 14, height * 0.7)
      let side = CGFloat(headings.map(\.count).max() ?? 5) * heading * 0.58 + 8
      let column = (box.size.width - side) / CGFloat(max(rows.count, 1))
      let size = min(wanted, 17, height * 0.72, (column - 4) / (0.6 * longest))
      HStack(spacing: 0) {
        VStack(alignment: .leading, spacing: 0) {
          Group {
            if estimated {
              Text(verbatim: words.estimate).fontWeight(.semibold).foregroundColor(palette.estimate)
                .overlay(alignment: .bottom) { Dashes(color: palette.estimate).offset(y: 1) }
            } else {
              Color.clear
            }
          }
          .frame(height: height)
          Text(verbatim: words.adhan).frame(height: height)
          Text(verbatim: words.iqama).frame(height: height)
        }
        .font(.system(size: heading))
        .foregroundColor(palette.textMuted)
        .padding(.leading, 6)
        .frame(width: side, alignment: .leading)
        .accessibilityHidden(true) // each column says what its times are
        ForEach(rows, id: \.self) { row in
          let isNext = row == next
          VStack(spacing: 0) {
            Text(verbatim: row.name).font(.system(size: min(size, 14), weight: isNext ? .semibold : .medium)).foregroundColor(palette.text)
              .frame(height: height)
            TimeText(time: row.adhan, size: size, weight: .regular).frame(height: height)
            TimeText(time: row.iqama, size: size, weight: .semibold).frame(height: height)
          }
          .padding(.horizontal, 2)
          .frame(width: column)
          .background {
            if isNext {
              VStack(spacing: 0) {
                palette.mark.frame(height: 3)
                mode == .fullColor ? palette.band : Color.white.opacity(0.15)
              }
              .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
            }
          }
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(Text(verbatim: row.spoken))
        }
      }
      .lineLimit(1)
      .minimumScaleFactor(0.6)
    }
  }
}
