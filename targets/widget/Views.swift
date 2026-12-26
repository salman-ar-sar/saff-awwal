import SwiftUI
import WidgetKit

private extension Color {
  init(hex: UInt32, opacity: Double = 1) {
    self.init(.sRGB, red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255, opacity: opacity)
  }
}

/// The values of src/theme/tokens.ts, under the same names.
struct Palette {
  let surface, text, textMuted, estimate, band, mark, carpetTop, carpetBottom, onCarpetSoft: Color
  let onCarpet = Color(hex: 0xFFF6F1)
  let onCarpetEstimate = Color(hex: 0xAEE1EF)
  let light = Color(hex: 0xFFE4D6)
  let place = Color(hex: 0xFFD6C2)

  static func of(_ scheme: ColorScheme) -> Palette { scheme == .dark ? dark : light }
  private static let light = Palette(
    surface: Color(hex: 0xFFFFFF), text: Color(hex: 0x1D1316), textMuted: Color(hex: 0x6A5A5F), estimate: Color(hex: 0x1C5F78),
    band: Color(hex: 0xF4E4E8), mark: Color(hex: 0x7A2338), carpetTop: Color(hex: 0x4E1423), carpetBottom: Color(hex: 0x7A2338),
    onCarpetSoft: Color(hex: 0xFFDCCB)
  )
  private static let dark = Palette(
    surface: Color(hex: 0x221A1D), text: Color(hex: 0xF8F1EF), textMuted: Color(hex: 0xBCADB0), estimate: Color(hex: 0x8FD0E4),
    band: Color(hex: 0x33191F), mark: Color(hex: 0xFFD9CA), carpetTop: Color(hex: 0x31101A), carpetBottom: Color(hex: 0x5F1C2E),
    onCarpetSoft: Color(hex: 0xFFD9CA)
  )

  var carpet: LinearGradient { LinearGradient(colors: [carpetTop, carpetBottom], startPoint: .top, endPoint: .bottom) }
}

struct SaffWidgetView: View {
  let moment: Moment
  var wide = false
  @Environment(\.widgetFamily) private var family

  private var rtl: Bool {
    switch moment.content {
    case .addMasjid: return Fallback.rtl
    case .stale(let snapshot), .next(let snapshot, _): return snapshot.rtl
    }
  }

  var body: some View {
    content
      .environment(\.layoutDirection, rtl ? .rightToLeft : .leftToRight)
      // The countdown's digits are the only text the phone writes. They are Latin in both languages, like the rest.
      .environment(\.locale, Locale(identifier: rtl ? "ar@numbers=latn" : "en"))
      .widgetURL(URL(string: "saffawwal:///"))
  }

  @ViewBuilder private var content: some View {
    switch family {
    case .accessoryInline: InlineView(content: moment.content)
    case .accessoryRectangular: LockView(content: moment.content).backdrop { Color.clear }
    case .systemMedium where wide: DayColumnsView(content: moment.content)
    case .systemMedium: MediumView(content: moment.content)
    case .systemLarge: DayTableView(content: moment.content)
    default: SmallView(content: moment.content)
    }
  }
}

extension View {
  /// iOS 17 wants to know what the background is, so that it can leave it out in StandBy.
  @ViewBuilder func backdrop<Fill: View>(@ViewBuilder _ fill: () -> Fill) -> some View {
    if #available(iOS 17, macOS 14, *) {
      containerBackground(for: .widget, content: fill)
    } else {
      background(fill())
    }
  }
}

private struct OnCarpet: ViewModifier {
  let palette: Palette
  @Environment(\.widgetRenderingMode) private var mode

  func body(content: Content) -> some View {
    content
      // A tinted Home Screen paints everything solid in one colour, which would hide the words.
      .background { if mode == .fullColor { palette.carpet } else { Color.white.opacity(0.12) } }
      .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
  }
}

extension View {
  func onCarpet(_ palette: Palette) -> some View { modifier(OnCarpet(palette: palette)) }
}

struct SmallView: View {
  let content: Moment.Content
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    CarpetPanel(content: content, inset: 16, dates: false).backdrop { Palette.of(scheme).carpet }
  }
}

struct MediumView: View {
  let content: Moment.Content
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    if case .next(let snapshot, let entry) = content, snapshot.days.indices.contains(entry.day) {
      GeometryReader { box in
        HStack(spacing: 10) {
          CarpetPanel(content: content, inset: 12, dates: true)
            .onCarpet(palette)
            .frame(width: min(142, box.size.width * 0.42))
          DayTable(rows: snapshot.days[entry.day].filter { !$0.minor }, next: snapshot.days[entry.day][safe: entry.row], label: entry.dayLabel ?? snapshot.masjid, words: snapshot.text)
            .padding(.vertical, 2)
        }
      }
      .padding(8)
      .backdrop { palette.surface }
    } else {
      CarpetPanel(content: content, inset: 16, dates: false).backdrop { palette.carpet }
    }
  }
}

extension Array {
  subscript(safe index: Int) -> Element? { indices.contains(index) ? self[index] : nil }
}

/// What the widget is for: the next time, on the carpet.
struct CarpetPanel: View {
  let content: Moment.Content
  let inset: CGFloat
  let dates: Bool
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: 0) {
      Group {
        switch content {
        case .addMasjid: message(Fallback.addMasjid, palette)
        case .stale(let snapshot): message(snapshot.text.stale, palette)
        case .next(let snapshot, let entry): next(snapshot, entry, palette)
        }
      }
      .padding(.horizontal, inset)
      .padding(.top, inset - 2)
      FrontRow(palette: palette).padding(.top, 8)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .dynamicTypeSize(...DynamicTypeSize.xLarge)
  }

  private func message(_ text: String, _ palette: Palette) -> some View {
    Text(verbatim: text)
      .font(.headline)
      .foregroundColor(palette.onCarpet)
      .minimumScaleFactor(0.7)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }

  private func next(_ snapshot: Snapshot, _ entry: Snapshot.Entry, _ palette: Palette) -> some View {
    let tone = entry.nextEstimated ? palette.onCarpetEstimate : palette.onCarpet
    return VStack(alignment: .leading, spacing: 0) {
      VStack(alignment: .leading, spacing: 0) {
        Text(verbatim: entry.nextLabel).font(.subheadline.weight(.semibold)).foregroundColor(palette.onCarpet)
        HStack(alignment: .firstTextBaseline, spacing: 4) {
          Text(verbatim: entry.nextTimeText).font(.system(size: 46, weight: .semibold)).monospacedDigit().tracking(-1.5)
          if let note = entry.nextNote { Text(verbatim: note).font(.footnote.weight(.semibold)) }
        }
        .foregroundColor(tone)
        .overlay(alignment: .bottom) { if entry.nextEstimated { Dashes(color: tone).offset(y: -1) } }
        if entry.nextEstimated { Text(verbatim: snapshot.text.estimate).font(.caption.weight(.semibold)).foregroundColor(tone) }
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(Text(verbatim: "\(entry.spoken). \(snapshot.masjid)"))
      Countdown(entry: entry, words: snapshot.text).font(.footnote.weight(.medium)).foregroundColor(palette.onCarpetSoft)
      if !dates, !entry.nextEstimated, let iqama = entry.iqamaText {
        Text(verbatim: entry.iqamaEstimated ? "\(iqama) \(snapshot.text.estimate)" : iqama)
          .font(.footnote.weight(.medium))
          .foregroundColor(entry.iqamaEstimated ? palette.onCarpetEstimate : palette.onCarpetSoft)
          .overlay(alignment: .bottom) { if entry.iqamaEstimated { Dashes(color: palette.onCarpetEstimate).offset(y: 1) } }
          .accessibilityHidden(true) // already in what is said for the time itself
      }
      Spacer(minLength: 2)
      Group {
        if let skips = entry.skips {
          Text(verbatim: skips).lineLimit(2)
        } else {
          if dates, !entry.nextEstimated { Text(verbatim: entry.gregorian) }
          Text(verbatim: entry.hijri)
        }
      }
      .font(.caption)
      .foregroundColor(palette.onCarpetSoft)
    }
    .lineLimit(1)
    .minimumScaleFactor(0.7)
  }
}

struct Countdown: View {
  let entry: Snapshot.Entry
  let words: Snapshot.Words
  var alignment: TextAlignment = .leading

  var body: some View {
    let parts = (entry.nextEstimated ? words.inAbout : words.in).components(separatedBy: "%s")
    (Text(verbatim: parts[0]) + Text(timerInterval: min(entry.start, entry.end)...entry.end, countsDown: true) + Text(verbatim: parts.dropFirst().joined()))
      .monospacedDigit()
      // A timer takes all the width there is and would centre itself in it.
      .multilineTextAlignment(alignment)
  }
}

/// The app's mark, still: a line of light and the places it falls on. It means nothing more here, so it is not spoken.
struct FrontRow: View {
  let palette: Palette

  var body: some View {
    VStack(spacing: 2) {
      LinearGradient(colors: [palette.light, palette.place], startPoint: .top, endPoint: .bottom).frame(height: 2.5)
      HStack(spacing: 2) {
        ForEach(0..<21, id: \.self) { _ in
          LinearGradient(colors: [palette.place.opacity(0.5), palette.place.opacity(0.1)], startPoint: .top, endPoint: .bottom)
        }
      }
      .frame(height: 9)
    }
    .accessibilityHidden(true)
  }
}

struct Dashes: View {
  let color: Color
  var body: some View {
    GeometryReader { box in
      Path { path in
        path.move(to: CGPoint(x: 0, y: 1))
        path.addLine(to: CGPoint(x: box.size.width, y: 1))
      }
      .stroke(color, style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
    }
    .frame(height: 2)
  }
}

struct DayTable: View {
  let rows: [Snapshot.Row]
  let next: Snapshot.Row?
  let label: String
  let words: Snapshot.Words
  @Environment(\.colorScheme) private var scheme
  @Environment(\.layoutDirection) private var direction
  @Environment(\.widgetRenderingMode) private var mode
  @ScaledMetric(relativeTo: .footnote) private var wanted: CGFloat = 14

  private var estimated: Bool { rows.contains { $0.adhan?.estimated == true || $0.iqama?.estimated == true } }

  var body: some View {
    let palette = Palette.of(scheme)
    GeometryReader { box in
      // On a Friday there are more rows, so the text gives a little instead of the last row being cut off.
      let height = box.size.height / CGFloat(rows.count + (estimated ? 2 : 1))
      let size = min(wanted, 17, height * 0.8, box.size.width / 12)
      VStack(spacing: 0) {
        line(size: size, height: height) {
          Text(verbatim: label).font(.system(size: size - 1, weight: .semibold))
        } adhan: {
          Text(verbatim: words.adhan)
        } iqama: {
          Text(verbatim: words.iqama)
        }
        .foregroundColor(palette.textMuted)
        .accessibilityHidden(true) // the time beside it says the day and the masjid
        ForEach(rows, id: \.self) { row in
          let isNext = row == next
          line(size: size, height: height) {
            Text(verbatim: row.name).font(.system(size: size, weight: isNext ? .semibold : .medium)).foregroundColor(palette.text)
          } adhan: {
            TimeText(time: row.adhan, size: size, weight: .regular)
          } iqama: {
            TimeText(time: row.iqama, size: size, weight: .semibold)
          }
          .background {
            if isNext {
              HStack(spacing: 0) {
                palette.mark.frame(width: 3)
                mode == .fullColor ? palette.band : Color.white.opacity(0.15)
              }
              .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
            }
          }
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(Text(verbatim: row.spoken))
        }
        if estimated {
          HStack(spacing: 0) {
            Text(verbatim: words.estimate)
              .font(.system(size: size - 1, weight: .semibold))
              .overlay(alignment: .bottom) { Dashes(color: palette.estimate).offset(y: 1) }
            Spacer(minLength: 0)
          }
          .foregroundColor(palette.estimate)
          .padding(.horizontal, 7)
          .frame(height: height)
          .accessibilityHidden(true)
        }
      }
    }
  }

  private func line<Name: View, Adhan: View, Iqama: View>(
    size: CGFloat, height: CGFloat, @ViewBuilder name: () -> Name, @ViewBuilder adhan: () -> Adhan, @ViewBuilder iqama: () -> Iqama
  ) -> some View {
    // Times and headings end at the physical right in both languages, as in the app.
    let edge: Alignment = direction == .rightToLeft ? .leading : .trailing
    return HStack(spacing: 6) {
      name().frame(maxWidth: .infinity, alignment: .leading)
      adhan().frame(width: size * 2.9, alignment: edge)
      iqama().frame(width: size * 2.9, alignment: edge)
    }
    .font(.system(size: size - 1))
    .lineLimit(1)
    .minimumScaleFactor(0.6)
    .padding(.horizontal, 7)
    .frame(height: height)
  }
}

/// A time as printed, or what an estimate looks like: its own colour, over dashes.
struct TimeText: View {
  let time: Snapshot.Time?
  let size: CGFloat
  let weight: Font.Weight
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    if let time {
      HStack(alignment: .firstTextBaseline, spacing: 2) {
        Text(verbatim: time.text).font(.system(size: size, weight: weight)).monospacedDigit()
        if let note = time.note { Text(verbatim: note).font(.system(size: size - 4, weight: .medium)) }
      }
      .foregroundColor(time.estimated ? palette.estimate : palette.text)
      .overlay(alignment: .bottom) { if time.estimated { Dashes(color: palette.estimate).offset(y: 1) } }
    } else {
      Color.clear.frame(height: 1)
    }
  }
}

struct LockView: View {
  let content: Moment.Content

  var body: some View {
    Group {
      switch content {
      case .addMasjid: Text(verbatim: Fallback.addMasjid).font(.headline)
      case .stale(let snapshot): Text(verbatim: snapshot.text.stale).font(.headline)
      case .next(let snapshot, let entry):
        VStack(alignment: .leading, spacing: 0) {
          VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: entry.nextLabel).font(.headline).widgetAccentable()
            Text(verbatim: [entry.nextTimeText, entry.nextNote, entry.nextEstimated ? snapshot.text.estimate : nil].compactMap { $0 }.joined(separator: " "))
              .font(.headline).monospacedDigit()
          }
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(Text(verbatim: entry.spoken))
          Countdown(entry: entry, words: snapshot.text).font(.subheadline).foregroundStyle(.secondary)
        }
        .lineLimit(1)
      }
    }
    .minimumScaleFactor(0.7)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
}

struct InlineView: View {
  let content: Moment.Content

  var body: some View {
    switch content {
    case .addMasjid: Text(verbatim: Fallback.addMasjid)
    case .stale(let snapshot): Text(verbatim: snapshot.text.stale)
    case .next(let snapshot, let entry):
      Text(verbatim: [entry.nextLabel, entry.nextTimeText, entry.nextNote, entry.nextEstimated ? snapshot.text.estimate : nil].compactMap { $0 }.joined(separator: " "))
        .accessibilityLabel(Text(verbatim: entry.spoken))
    }
  }
}
