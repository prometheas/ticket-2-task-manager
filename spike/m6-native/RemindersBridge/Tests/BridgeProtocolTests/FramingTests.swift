import XCTest
@testable import BridgeProtocol

final class FramingTests: XCTestCase {
  func testRoundTrip() throws {
    let pipe = Pipe()
    let payload = Data(#"{"id":"1","method":"ping"}"#.utf8)
    try Framing.write(payload, to: pipe.fileHandleForWriting)
    try pipe.fileHandleForWriting.close()
    let read = try Framing.read(from: pipe.fileHandleForReading)
    XCTAssertEqual(read, payload)
    XCTAssertNil(try Framing.read(from: pipe.fileHandleForReading), "EOF gives nil")
  }

  func testRejectsOversizedFrame() throws {
    let pipe = Pipe()
    var length = UInt32(2_000_000)
    let header = withUnsafeBytes(of: &length) { Data($0) }
    try pipe.fileHandleForWriting.write(contentsOf: header)
    try pipe.fileHandleForWriting.close()
    XCTAssertThrowsError(try Framing.read(from: pipe.fileHandleForReading)) { error in
      XCTAssertEqual((error as? BridgeError)?.code, .tooLarge)
    }
  }
}
