import CoreGraphics
import Foundation
import ImageIO
import Vision

/// Apple Vision and nothing else, so tools/main.swift can run the very same code on a Mac.
enum TextReading {
  /// Enough for small print on a whole page, without holding a 48-megapixel photo in memory.
  static let readSide = 4096

  struct Token {
    let text: String
    let confidence: Float
    /// Clockwise from the top left of the text, in 0..1 of the photo, y downwards.
    let quad: [CGPoint]

    var record: [String: Any] {
      ["text": text, "confidence": Double(confidence), "quad": quad.map { ["x": Double($0.x), "y": Double($0.y)] }]
    }
  }

  /// Turned the way it was taken, and never enlarged.
  static func upright(_ source: CGImageSource, side: Int) -> CGImage? {
    CGImageSourceCreateThumbnailAtIndex(source, 0, [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: side,
    ] as CFDictionary)
  }

  /// Vision reads the digits of the language it is given first, and turns Arabic digits into Latin letters ("V:EY").
  /// A page with many of those is read again as Arabic.
  static func page(_ image: CGImage) throws -> (tokens: [Token], arabic: Bool) {
    let latin = try words(in: image, arabicFirst: false)
    let times = count("[0-9][:.][0-9]{2}", in: latin), garbled = count("[A-Za-z\u{C0}-\u{FF}\u{A3}][:.]|[:.][A-Za-z\u{C0}-\u{FF}\u{A3}*+\u{2022}-]", in: latin)
    if !hasArabic || (times >= 20 && garbled * 2 < times) { return (latin, false) }
    let arabic = try words(in: image, arabicFirst: true)
    return count("[\u{660}-\u{669}\u{6F0}-\u{6F9}]", in: arabic) > max(20, times) ? (arabic, true) : (latin, false)
  }

  private static func count(_ pattern: String, in tokens: [Token]) -> Int {
    tokens.filter { $0.text.range(of: pattern, options: .regularExpression) != nil }.count
  }

  private static func words(in image: CGImage, arabicFirst: Bool) throws -> [Token] {
    try recognize(image, arabicFirst: arabicFirst).flatMap { observation -> [Token] in
      guard let best = observation.topCandidates(1).first else { return [] }
      var tokens: [Token] = []
      var start = best.string.startIndex
      while start < best.string.endIndex {
        guard let from = best.string[start...].firstIndex(where: { !$0.isWhitespace }) else { break }
        let to = best.string[from...].firstIndex(where: { $0.isWhitespace }) ?? best.string.endIndex
        let box = (try? best.boundingBox(for: from..<to)) ?? observation
        tokens.append(Token(text: String(best.string[from..<to]), confidence: best.confidence, quad: corners(box)))
        start = to
      }
      return tokens
    }
  }

  /// Small enough to send to JavaScript, large enough to tell a ditto mark from a time.
  static let greyWidth = 32, greyHeight = 24

  /// One crop, enlarged, which reads cells the whole page missed. `grey` is the crop as 32 by 24 brightness values, row by row.
  static func cell(_ image: CGImage, box: CGRect, arabic: Bool) throws -> [String: Any]? {
    let full = CGRect(x: 0, y: 0, width: image.width, height: image.height)
    let area = CGRect(
      x: box.minX * full.width, y: box.minY * full.height, width: box.width * full.width, height: box.height * full.height
    ).integral.intersection(full)
    guard area.width >= 4, area.height >= 4, let crop = image.cropping(to: area) else { return nil }
    let scale = max(1, 96 / area.height), margin: CGFloat = 32
    let size = CGSize(width: (area.width * scale + margin * 2).rounded(), height: (area.height * scale + margin * 2).rounded())
    guard let context = CGContext(
      data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { return nil }
    context.interpolationQuality = .high
    // Stretched underneath, the crop gives the margin its own background: a white frame round a dark cell reads as a character.
    context.draw(crop, in: CGRect(origin: .zero, size: size))
    context.draw(crop, in: CGRect(x: margin, y: margin, width: size.width - margin * 2, height: size.height - margin * 2))
    guard let padded = context.makeImage() else { return nil }
    let lines = try recognize(padded, arabicFirst: arabic).compactMap { $0.topCandidates(1).first }
    return [
      "text": lines.map(\.string).joined(separator: " "), "confidence": Double(lines.map(\.confidence).min() ?? 0), "grey": grey(crop),
    ]
  }

  private static func grey(_ crop: CGImage) -> [Int] {
    var pixels = [UInt8](repeating: 0, count: greyWidth * greyHeight)
    let context = CGContext(
      data: &pixels, width: greyWidth, height: greyHeight, bitsPerComponent: 8, bytesPerRow: greyWidth,
      space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
    context?.interpolationQuality = .high
    context?.draw(crop, in: CGRect(x: 0, y: 0, width: greyWidth, height: greyHeight))
    return pixels.map(Int.init)
  }

  static let hasArabic = ((try? VNRecognizeTextRequest().supportedRecognitionLanguages()) ?? []).contains("ar-SA")

  private static func recognize(_ image: CGImage, arabicFirst: Bool) throws -> [VNRecognizedTextObservation] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    request.minimumTextHeight = 0
    request.recognitionLanguages = arabicFirst && hasArabic ? ["ar-SA", "en-US"] : hasArabic ? ["en-US", "ar-SA"] : ["en-US"]
    try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
    return request.results ?? []
  }

  private static func corners(_ box: VNRectangleObservation) -> [CGPoint] {
    [box.topLeft, box.topRight, box.bottomRight, box.bottomLeft].map { CGPoint(x: $0.x, y: 1 - $0.y) }
  }
}
