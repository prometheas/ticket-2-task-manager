import Foundation

/// Native messaging framing: 4-byte native-endian unsigned length, then UTF-8 JSON.
public enum Framing {
  /// Browsers refuse host replies above 1 MB.
  public static let maxFrame = 1_048_576

  /// nil at EOF; throws `BridgeError(.tooLarge)` past `maxFrame`, `.badRequest` on a short read.
  public static func read(from handle: FileHandle) throws -> Data? {
    guard let header = try handle.read(upToCount: 4), !header.isEmpty else { return nil }
    guard header.count == 4 else { throw BridgeError(code: .badRequest, message: "short frame header") }
    let length = Int(header.withUnsafeBytes { $0.load(as: UInt32.self) })
    guard length <= maxFrame else { throw BridgeError(code: .tooLarge, message: "frame of \(length) bytes exceeds \(maxFrame)") }
    var body = Data()
    while body.count < length {
      guard let chunk = try handle.read(upToCount: length - body.count), !chunk.isEmpty else {
        throw BridgeError(code: .badRequest, message: "frame body ended early")
      }
      body.append(chunk)
    }
    return body
  }

  public static func write(_ payload: Data, to handle: FileHandle) throws {
    guard payload.count <= maxFrame else { throw BridgeError(code: .tooLarge, message: "reply of \(payload.count) bytes exceeds \(maxFrame)") }
    var length = UInt32(payload.count)
    let header = withUnsafeBytes(of: &length) { Data($0) }
    try handle.write(contentsOf: header)
    try handle.write(contentsOf: payload)
  }
}
