import ExpoModulesCore
import ImageIO
import UniformTypeIdentifiers

/// Nothing here touches the network. The only file written is the copy of the photo the user is about to check.
public class BoardReaderModule: Module {
  /// Enough for digits far from the camera, without holding a 48-megapixel photo in memory.
  private static let readSide = 4096
  private static let keepSide = 2000

  public func definition() -> ModuleDefinition {
    Name("BoardReader")

    // Async functions run off the main thread.
    AsyncFunction("read") { (url: URL) -> [String: Any] in
      guard let source = CGImageSourceCreateWithURL(url as CFURL, nil), let image = Self.upright(source, side: Self.readSide) else {
        throw UnreadablePhotoException()
      }
      let json = try Self.read(image)
      guard let kept = Self.upright(source, side: Self.keepSide) else { throw UnreadablePhotoException() }
      let cache = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      let photo = cache.appendingPathComponent("board-\(UUID().uuidString).jpg")
      try Self.write(kept, to: photo)
      return ["json": json, "photo": photo.absoluteString, "width": kept.width, "height": kept.height]
    }
  }

  /// Turned the way it was taken, and never enlarged.
  private static func upright(_ source: CGImageSource, side: Int) -> CGImage? {
    CGImageSourceCreateThumbnailAtIndex(source, 0, [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: side,
    ] as CFDictionary)
  }

  private static func read(_ image: CGImage) throws -> String {
    // The stored values, not converted ones: turning Display P3 into sRGB clips the lit reds and ruins small boards.
    let own = image.colorSpace.flatMap { $0.model == .rgb && $0.supportsOutput ? $0 : nil }
    guard let space = own ?? CGColorSpace(name: CGColorSpace.sRGB),
      let context = CGContext(
        data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0, space: space,
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue)
    else { throw UnreadablePhotoException() }
    context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    guard let data = context.data else { throw UnreadablePhotoException() }
    return SaffReadBoard(data.assumingMemoryBound(to: UInt8.self), context.width, context.height, context.bytesPerRow)
  }

  /// Only the pixels: where and when the photo was taken is left behind.
  private static func write(_ image: CGImage, to url: URL) throws {
    guard let out = CGImageDestinationCreateWithURL(url as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { throw UnreadablePhotoException() }
    CGImageDestinationAddImage(out, image, [kCGImageDestinationLossyCompressionQuality: 0.8] as CFDictionary)
    guard CGImageDestinationFinalize(out) else { throw UnreadablePhotoException() }
  }
}

internal final class UnreadablePhotoException: Exception, @unchecked Sendable {
  override var reason: String { "The photo could not be opened" }
}
