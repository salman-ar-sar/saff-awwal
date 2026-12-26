import Foundation

/// WidgetSnapshot in src/core/types.ts. Everything here is ready to show. Nothing is worked out on this side.
struct Snapshot: Decodable {
  struct Words: Decodable {
    let adhan: String
    let iqama: String
    let estimate: String
    let stale: String
    let `in`: String
    let inAbout: String
  }
  struct Time: Decodable, Hashable {
    let text: String
    let note: String?
    let estimated: Bool
  }
  struct Row: Decodable, Hashable {
    let name: String
    let adhan: Time?
    let iqama: Time?
    let minor: Bool
    let spoken: String
  }
  struct Entry: Decodable {
    let from: Double
    let gregorian: String
    let hijri: String
    let nextLabel: String
    let nextAt: Double
    let nextTimeText: String
    let nextNote: String?
    let nextEstimated: Bool
    let iqamaText: String?
    let iqamaEstimated: Bool
    let skips: String?
    let day: Int
    let row: Int
    let dayLabel: String?
    let spoken: String

    var start: Date { Date(timeIntervalSince1970: from / 1000) }
    var end: Date { Date(timeIntervalSince1970: nextAt / 1000) }
  }

  let v: Int
  let masjid: String
  let rtl: Bool
  let staleAfter: Double
  let text: Words
  let entries: [Entry]
  let days: [[Row]]

  var stale: Date { Date(timeIntervalSince1970: staleAfter / 1000) }

  /// Written by modules/widget/ios/SaffWidgetModule.swift. Nil when there is no masjid.
  static func saved() -> Snapshot? {
    guard
      let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.saffawwal.app"),
      let data = try? Data(contentsOf: folder.appendingPathComponent("widget.json")),
      let snapshot = try? JSONDecoder().decode(Snapshot.self, from: data),
      snapshot.v == 1
    else { return nil }
    return snapshot
  }
}

/// The few words needed when the app has not left any, in the phone's language.
enum Fallback {
  private static var arabic: Bool { Locale.preferredLanguages.first?.hasPrefix("ar") ?? false }
  static var rtl: Bool { arabic }
  static var next: String { arabic ? "الصلاة القادمة" : "Next prayer" }
  static var day: String { arabic ? "اليوم كاملًا بعرض الشاشة" : "Whole day, wide" }
  static var dayAbout: String {
    arabic ? "كل أوقات الأذان والإقامة، مع الوقت المتبقي للوقت القادم." : "Every Adhan and Iqama, with the time left until the next one."
  }
  static var table: String { arabic ? "اليوم كاملًا في جدول" : "Whole day, table" }
  static var tableAbout: String { arabic ? "الصلاة القادمة فوق جدول اليوم." : "The next prayer above a table of the day." }
  static var about: String { arabic ? "الصلاة القادمة في مسجدك، والوقت المتبقي لها." : "The next prayer at your masjid, and how long is left." }
  static var addMasjid: String { arabic ? "أضف مسجدك" : "Add your masjid" }

  /// Only for the widget gallery and while the phone is loading.
  static func sample(now: Date) -> Snapshot {
    func row(_ en: String, _ ar: String, _ adhan: String, _ iqama: String) -> Snapshot.Row {
      let name = arabic ? ar : en
      return Snapshot.Row(
        name: name, adhan: .init(text: adhan, note: nil, estimated: false), iqama: .init(text: iqama, note: nil, estimated: false),
        minor: false, spoken: name
      )
    }
    let from = now.timeIntervalSince1970 * 1000
    let label = arabic ? "إقامة العصر" : "Asr Iqama"
    return Snapshot(
      v: 1, masjid: "", rtl: arabic, staleAfter: from + 86_400_000,
      text: .init(
        adhan: arabic ? "الأذان" : "Adhan", iqama: arabic ? "الإقامة" : "Iqama", estimate: arabic ? "تقديري" : "Estimate", stale: "",
        in: arabic ? "بعد %s" : "in %s", inAbout: arabic ? "بعد نحو %s" : "in about %s"
      ),
      entries: [
        .init(
          from: from, gregorian: arabic ? "الجمعة 25 ديسمبر" : "Friday 25 December", hijri: arabic ? "16 رجب 1448 هـ" : "16 Rajab 1448 AH",
          nextLabel: label, nextAt: from + 720_000, nextTimeText: "4:05", nextNote: nil, nextEstimated: false, iqamaText: nil,
          iqamaEstimated: false, skips: nil, day: 0, row: 2, dayLabel: nil, spoken: "\(label), 4:05"
        )
      ],
      days: [[
        row("Fajr", "الفجر", "5:20", "5:45"), row("Dhuhr", "الظهر", "12:25", "12:45"), row("Asr", "العصر", "3:45", "4:05"),
        row("Maghrib", "المغرب", "6:10", "6:15"), row("Isha", "العشاء", "7:25", "8:00")
      ]]
    )
  }
}
