import ExpoModulesCore
import WidgetKit

/// Leaves the snapshot where the widget (targets/widget) can read it. The App Group is the only place both may open.
public class SaffWidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SaffWidget")

    AsyncFunction("publish") { (snapshot: String?) in
      guard let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.saffawwal.app") else {
        throw AppGroupException()
      }
      let file = folder.appendingPathComponent("widget.json")
      let before = try? Data(contentsOf: file)
      let after = snapshot.map { Data($0.utf8) }
      // From the background the phone allows only so many reloads a day.
      if before == after { return }
      if let after {
        // The lock screen widget is read while the phone is locked.
        try after.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      } else {
        try FileManager.default.removeItem(at: file)
      }
      WidgetCenter.shared.reloadAllTimelines()
    }

    // iOS has no way for an app to offer its widgets.
    AsyncFunction("canPin") { false }
    AsyncFunction("pin") { (_: String) in }
  }
}

final class AppGroupException: Exception, @unchecked Sendable {
  override var reason: String { "The app was signed without its App Group" }
}
