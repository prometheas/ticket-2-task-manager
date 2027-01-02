import SwiftUI
import BridgeEventKit
import BridgeProtocol

@main
struct TicketToTaskApp: App {
  var body: some Scene { WindowGroup { ContentView() } }
}

struct ContentView: View {
  @State private var status = "Open Safari, Settings, Extensions, and turn on Ticket to Task."
  private let bridge = Bridge(appVersion: "0.6.0-spike")
  var body: some View {
    VStack(spacing: 12) {
      Text("Ticket to Task (spike)").font(.title2)
      Text(status).frame(maxWidth: 360)
      Button("Request Reminders access (macOS will show a prompt)") {
        Task {
          let reply = await bridge.handle(Request(id: "ui", method: .requestAccess))
          let data = try? JSONEncoder().encode(reply)
          status = data.flatMap { String(data: $0, encoding: .utf8) } ?? "encoding failed"
        }
      }
    }.padding(24)
  }
}
