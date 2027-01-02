import Foundation
import BridgeEventKit
import BridgeProtocol

/// stdio native messaging host for Zen and Chromium. Reads frames until EOF; replies in order.
let bridge = Bridge(appVersion: "0.6.0-spike")
let input = FileHandle.standardInput
let output = FileHandle.standardOutput
let log = FileHandle.standardError

Task {
  do {
    while let frame = try Framing.read(from: input) {
      let reply: Reply
      if let request = try? JSONDecoder().decode(Request.self, from: frame) {
        reply = await bridge.handle(request)
      } else {
        reply = .failure(id: "?", BridgeError(code: .badRequest, message: "frame is not a bridge request"))
      }
      try Framing.write(try JSONEncoder().encode(reply), to: output)
    }
  } catch {
    try? log.write(contentsOf: Data("helper: \(error)\n".utf8))
  }
  exit(0)
}
RunLoop.main.run()
