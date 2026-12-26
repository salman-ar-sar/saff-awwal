import SwiftUI
import WidgetKit

struct Moment: TimelineEntry {
  enum Content {
    case addMasjid
    case stale(Snapshot)
    case next(Snapshot, Snapshot.Entry)
  }
  let date: Date
  let content: Content

  static func at(_ date: Date, in snapshot: Snapshot?) -> Moment {
    guard let snapshot else { return Moment(date: date, content: .addMasjid) }
    guard date < snapshot.stale, let entry = snapshot.entries.last(where: { $0.start <= date }) else {
      return Moment(date: date, content: .stale(snapshot))
    }
    return Moment(date: date, content: .next(snapshot, entry))
  }
}

struct Provider: TimelineProvider {
  /// About four days. The phone keeps a drawing of each, so it is asked for the rest later.
  private let most = 50

  func placeholder(in context: Context) -> Moment {
    let now = Date()
    return .at(now, in: Fallback.sample(now: now))
  }

  func getSnapshot(in context: Context, completion: @escaping (Moment) -> Void) {
    let now = Date()
    let moment = Moment.at(now, in: Snapshot.saved())
    if context.isPreview, case .addMasjid = moment.content { return completion(placeholder(in: context)) }
    completion(moment)
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<Moment>) -> Void) {
    let now = Date()
    guard let snapshot = Snapshot.saved() else {
      return completion(Timeline(entries: [.at(now, in: nil)], policy: .never))
    }
    let changes = (snapshot.entries.map(\.start) + [snapshot.stale]).filter { $0 > now }
    let dates = [now] + changes.prefix(most)
    completion(Timeline(
      entries: dates.map { .at($0, in: snapshot) },
      // The app reloads the widgets itself whenever anything is different.
      policy: changes.count > most ? .after(dates[dates.count - 1]) : .never
    ))
  }
}

@main
struct SaffWidgets: WidgetBundle {
  var body: some Widget {
    SaffWidget()
    SaffDay()
    SaffTable()
  }
}

/// The whole day across the screen.
struct SaffDay: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "SaffDay", provider: Provider()) { SaffWidgetView(moment: $0, wide: true) }
      .configurationDisplayName(Text(verbatim: Fallback.day))
      .description(Text(verbatim: Fallback.dayAbout))
      .supportedFamilies([.systemMedium])
      .contentMarginsDisabled()
  }
}

struct SaffTable: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "SaffTable", provider: Provider()) { SaffWidgetView(moment: $0) }
      .configurationDisplayName(Text(verbatim: Fallback.table))
      .description(Text(verbatim: Fallback.tableAbout))
      .supportedFamilies([.systemLarge])
      .contentMarginsDisabled()
  }
}

struct SaffWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "SaffWidget", provider: Provider()) { SaffWidgetView(moment: $0) }
      .configurationDisplayName(Text(verbatim: Fallback.next))
      .description(Text(verbatim: Fallback.about))
      .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
      .contentMarginsDisabled()
  }
}
