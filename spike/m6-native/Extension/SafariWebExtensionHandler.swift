import Foundation
import SafariServices
import BridgeEventKit
import BridgeProtocol

/// Safari delivers each browser.runtime.sendNativeMessage call here, in the sandboxed appex.
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
  private static let bridge = Bridge(appVersion: "0.6.0-spike")

  func beginRequest(with context: NSExtensionContext) {
    let item = context.inputItems.first as? NSExtensionItem
    let message = item?.userInfo?[SFExtensionMessageKey]
    guard let message, JSONSerialization.isValidJSONObject(message),
          let data = try? JSONSerialization.data(withJSONObject: message),
          let request = try? JSONDecoder().decode(Request.self, from: data) else {
      complete(context, with: .failure(id: "?", BridgeError(code: .badRequest, message: "message is not a bridge request")))
      return
    }
    Task {
      let reply = await Self.bridge.handle(request)
      complete(context, with: reply)
    }
  }

  private func complete(_ context: NSExtensionContext, with reply: Reply) {
    let data = (try? JSONEncoder().encode(reply)) ?? Data("{}".utf8)
    let object = (try? JSONSerialization.jsonObject(with: data)) ?? [:]
    let response = NSExtensionItem()
    response.userInfo = [SFExtensionMessageKey: object]
    context.completeRequest(returningItems: [response])
  }
}
