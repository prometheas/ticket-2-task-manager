// swift-tools-version: 6.0
import PackageDescription

let package = Package(
  name: "RemindersBridge",
  platforms: [.macOS(.v14)],
  products: [
    .library(name: "BridgeProtocol", targets: ["BridgeProtocol"]),
    .library(name: "BridgeEventKit", targets: ["BridgeEventKit"]),
  ],
  targets: [
    .target(name: "BridgeProtocol"),
    .target(name: "BridgeEventKit", dependencies: ["BridgeProtocol"],
            linkerSettings: [.linkedFramework("EventKit")]),
    .testTarget(name: "BridgeProtocolTests", dependencies: ["BridgeProtocol"]),
  ]
)
