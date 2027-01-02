import XCTest
@testable import BridgeProtocol

final class MessagesTests: XCTestCase {
  func testDecodesCreateRequest() throws {
    let json = #"{"id":"r1","method":"create","params":{"title":"Fix DEMO-42","notes":"body\nhttps://demo.atlassian.net/browse/DEMO-42","listId":"L1"}}"#
    let request = try JSONDecoder().decode(Request.self, from: Data(json.utf8))
    XCTAssertEqual(request.id, "r1")
    guard case .create(let params) = request.method else { return XCTFail("not create") }
    XCTAssertEqual(params.title, "Fix DEMO-42")
    XCTAssertEqual(params.listId, "L1")
  }

  func testUnknownMethodFailsDecoding() {
    let json = #"{"id":"r2","method":"delete","params":{}}"#
    XCTAssertThrowsError(try JSONDecoder().decode(Request.self, from: Data(json.utf8)))
  }

  func testEncodesErrorReply() throws {
    let reply = Reply.failure(id: "r3", .init(code: .accessDenied, message: "Reminders access denied"))
    let data = try JSONEncoder().encode(reply)
    let object = try JSONSerialization.jsonObject(with: data) as? [String: Any]
    let error = object?["error"] as? [String: Any]
    XCTAssertEqual(error?["code"] as? String, "access-denied")
    XCTAssertNil(object?["result"])
  }
}
