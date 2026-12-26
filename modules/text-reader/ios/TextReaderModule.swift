import ExpoModulesCore
import ImageIO
import UniformTypeIdentifiers

/// Nothing here touches the network. The only file written is the copy of the photo the user is about to check.
public class TextReaderModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TextReader")

    Constant("digits") { TextReading.hasArabic ? ["latin", "arabic"] : ["latin"] }

    // Async functions run off the main thread.
    AsyncFunction("read") { (url: URL) -> [String: Any] in
      let image = try Self.open(url)
      let page = try TextReading.page(image)
      let cache = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      let photo = cache.appendingPathComponent("text-\(UUID().uuidString).jpg")
      try Self.write(image, to: photo)
      return [
        "tokens": page.tokens.map(\.record), "width": image.width, "height": image.height, "photo": photo.absoluteString,
        "digits": page.arabic ? "arabic" : "latin",
      ]
    }

    AsyncFunction("readCells") { (photo: URL, boxes: [[String: Double]], digits: String) -> [Any] in
      let image = try Self.open(photo)
      return try boxes.map { box -> Any in
        // Hundreds of crops in a row would otherwise all stay in memory until the last.
        try autoreleasepool {
          let area = CGRect(x: box["x"] ?? 0, y: box["y"] ?? 0, width: box["w"] ?? 0, height: box["h"] ?? 0)
          return try TextReading.cell(image, box: area, arabic: digits == "arabic") ?? NSNull()
        }
      }
    }
  }

  private static func open(_ url: URL) throws -> CGImage {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil), let image = TextReading.upright(source, side: TextReading.readSide) else {
      throw UnreadablePhotoException()
    }
    return image
  }

  /// Only the pixels: where and when the photo was taken is left behind. Full size, so small print can be read again.
  private static func write(_ image: CGImage, to url: URL) throws {
    guard let out = CGImageDestinationCreateWithURL(url as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { throw UnreadablePhotoException() }
    CGImageDestinationAddImage(out, image, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
    guard CGImageDestinationFinalize(out) else { throw UnreadablePhotoException() }
  }
}

internal final class UnreadablePhotoException: Exception, @unchecked Sendable {
  override var reason: String { "The photo could not be opened" }
}
