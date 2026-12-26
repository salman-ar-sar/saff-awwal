import AVFoundation
import ExpoModulesCore

/// iOS plays only uncompressed sounds, from Library/Sounds or the app itself, and swaps in its own sound for one of
/// 30 seconds or more. So whatever the user picked is rewritten as plain 16-bit audio.
public class AlertSoundsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AlertSounds")

    // Async functions run off the main thread.
    AsyncFunction("importSound") { (source: URL, name: String, maxMs: Int) -> [String: Any] in
      let scoped = source.startAccessingSecurityScopedResource()
      defer { if scoped { source.stopAccessingSecurityScopedResource() } }
      guard let input = try? AVAudioFile(forReading: source), input.length > 0 else { throw SoundUnreadableException() }
      let durationMs = Int((Double(input.length) / input.processingFormat.sampleRate * 1000).rounded(.up))
      if durationMs > maxMs { throw SoundTooLongException() }
      let fileName = "\(name).caf"
      do {
        try FileManager.default.createDirectory(at: Self.folder(), withIntermediateDirectories: true)
        let target = try Self.folder().appendingPathComponent(fileName)
        try? FileManager.default.removeItem(at: target)
        do {
          try Self.rewrite(input, to: target)
        } catch {
          try? FileManager.default.removeItem(at: target)
          throw error
        }
      } catch {
        throw SoundCopyException().causedBy(error)
      }
      return ["fileName": fileName, "durationMs": durationMs]
    }

    AsyncFunction("soundExists") { (fileName: String) -> Bool in
      FileManager.default.fileExists(atPath: try Self.file(fileName).path)
    }

    AsyncFunction("removeSound") { (fileName: String) -> Bool in
      (try? FileManager.default.removeItem(at: Self.file(fileName))) != nil
    }
  }

  private static func folder() throws -> URL {
    try FileManager.default.url(for: .libraryDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      .appendingPathComponent("Sounds", isDirectory: true)
  }

  /// The name alone, so nothing outside the folder can be reached.
  private static func file(_ name: String) throws -> URL {
    try folder().appendingPathComponent((name as NSString).lastPathComponent)
  }

  private static func rewrite(_ input: AVAudioFile, to target: URL) throws {
    let format = input.processingFormat
    let output = try AVAudioFile(
      forWriting: target,
      settings: [
        AVFormatIDKey: kAudioFormatLinearPCM,
        AVSampleRateKey: format.sampleRate,
        AVNumberOfChannelsKey: format.channelCount,
        AVLinearPCMBitDepthKey: 16,
        AVLinearPCMIsFloatKey: false,
        AVLinearPCMIsBigEndianKey: false
      ],
      commonFormat: format.commonFormat,
      interleaved: format.isInterleaved
    )
    guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 32_768) else { throw SoundUnreadableException() }
    while input.framePosition < input.length {
      try input.read(into: buffer)
      if buffer.frameLength == 0 { break }
      try output.write(from: buffer)
    }
  }
}

// The codes are ERR_SOUND_TOO_LONG, ERR_SOUND_UNREADABLE and ERR_SOUND_COPY, the same as on Android.
final class SoundTooLongException: Exception {
  override var reason: String { "The sound is too long" }
}
final class SoundUnreadableException: Exception {
  override var reason: String { "Not a sound this phone can play" }
}
final class SoundCopyException: Exception {
  override var reason: String { "The sound could not be copied" }
}
