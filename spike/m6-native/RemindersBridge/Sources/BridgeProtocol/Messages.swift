import Foundation

public struct CreateParams: Codable, Sendable, Equatable {
  public var listId: String?
  public var title: String
  public var notes: String?
  /// ISO date, YYYY-MM-DD.
  public var due: String?
  /// 1 (high) to 3 (low); nil for none.
  public var priority: Int?
  public init(listId: String? = nil, title: String, notes: String? = nil, due: String? = nil, priority: Int? = nil) {
    self.listId = listId; self.title = title; self.notes = notes; self.due = due; self.priority = priority
  }
}

public struct ItemRef: Codable, Sendable, Equatable {
  public var id: String
  public var externalId: String?
  public var listId: String?
  public init(id: String, externalId: String? = nil, listId: String? = nil) {
    self.id = id; self.externalId = externalId; self.listId = listId
  }
}

public struct InspectParams: Codable, Sendable, Equatable {
  public var items: [ItemRef]
  public init(items: [ItemRef]) { self.items = items }
}

public struct FindParams: Codable, Sendable, Equatable {
  public var urlPrefixes: [String]
  public var listIds: [String]?
  public init(urlPrefixes: [String], listIds: [String]? = nil) { self.urlPrefixes = urlPrefixes; self.listIds = listIds }
}

public enum Method: Sendable, Equatable {
  case ping
  case requestAccess
  case lists
  case create(CreateParams)
  case inspect(InspectParams)
  case find(FindParams)
}

public struct Request: Sendable, Equatable {
  public var id: String
  public var method: Method
  public init(id: String, method: Method) { self.id = id; self.method = method }
}

extension Request: Codable {
  enum Keys: String, CodingKey { case id, method, params }
  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: Keys.self)
    id = try c.decode(String.self, forKey: .id)
    switch try c.decode(String.self, forKey: .method) {
    case "ping": method = .ping
    case "requestAccess": method = .requestAccess
    case "lists": method = .lists
    case "create": method = .create(try c.decode(CreateParams.self, forKey: .params))
    case "inspect": method = .inspect(try c.decode(InspectParams.self, forKey: .params))
    case "find": method = .find(try c.decode(FindParams.self, forKey: .params))
    case let other:
      throw DecodingError.dataCorruptedError(forKey: .method, in: c, debugDescription: "unknown method \(other)")
    }
  }
  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: Keys.self)
    try c.encode(id, forKey: .id)
    switch method {
    case .ping: try c.encode("ping", forKey: .method)
    case .requestAccess: try c.encode("requestAccess", forKey: .method)
    case .lists: try c.encode("lists", forKey: .method)
    case .create(let p): try c.encode("create", forKey: .method); try c.encode(p, forKey: .params)
    case .inspect(let p): try c.encode("inspect", forKey: .method); try c.encode(p, forKey: .params)
    case .find(let p): try c.encode("find", forKey: .method); try c.encode(p, forKey: .params)
    }
  }
}

public struct ReminderList: Codable, Sendable, Equatable {
  public var id: String, title: String, source: String, writable: Bool
  public init(id: String, title: String, source: String, writable: Bool) {
    self.id = id; self.title = title; self.source = source; self.writable = writable
  }
}

public struct CreatedItem: Codable, Sendable, Equatable {
  public var id: String, externalId: String?, listId: String
  public init(id: String, externalId: String?, listId: String) { self.id = id; self.externalId = externalId; self.listId = listId }
}

public enum InspectItem: Codable, Sendable, Equatable {
  case found(completed: Bool, listId: String)
  case relinked(id: String)
  case missing
  enum Keys: String, CodingKey { case status, completed, listId, id }
  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: Keys.self)
    switch try c.decode(String.self, forKey: .status) {
    case "found": self = .found(completed: try c.decode(Bool.self, forKey: .completed), listId: try c.decode(String.self, forKey: .listId))
    case "relinked": self = .relinked(id: try c.decode(String.self, forKey: .id))
    default: self = .missing
    }
  }
  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: Keys.self)
    switch self {
    case .found(let completed, let listId):
      try c.encode("found", forKey: .status); try c.encode(completed, forKey: .completed); try c.encode(listId, forKey: .listId)
    case .relinked(let id): try c.encode("relinked", forKey: .status); try c.encode(id, forKey: .id)
    case .missing: try c.encode("missing", forKey: .status)
    }
  }
}

public struct FoundItem: Codable, Sendable, Equatable {
  public var id: String, externalId: String?, listId: String, title: String, url: String
  public init(id: String, externalId: String?, listId: String, title: String, url: String) {
    self.id = id; self.externalId = externalId; self.listId = listId; self.title = title; self.url = url
  }
}

public struct PingResult: Codable, Sendable, Equatable {
  public var `protocol`: Int, app: String, access: String
  public init(protocol: Int, app: String, access: String) { self.protocol = `protocol`; self.app = app; self.access = access }
}

public struct BridgeError: Codable, Sendable, Equatable, Error {
  public enum Code: String, Codable, Sendable { case accessDenied = "access-denied", notFound = "not-found", noStore = "no-store", badRequest = "bad-request", tooLarge = "too-large", unsupportedProtocol = "unsupported-protocol" }
  public var code: Code, message: String
  public init(code: Code, message: String) { self.code = code; self.message = message }
}

/// A reply carries either a JSON result or an error, never both.
public enum Reply: Sendable {
  case success(id: String, result: any Encodable & Sendable)
  case failure(id: String, BridgeError)
}

extension Reply: Encodable {
  enum Keys: String, CodingKey { case id, result, error }
  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: Keys.self)
    switch self {
    case .success(let id, let result):
      try c.encode(id, forKey: .id); try c.encode(AnyEncodable(result), forKey: .result)
    case .failure(let id, let error):
      try c.encode(id, forKey: .id); try c.encode(error, forKey: .error)
    }
  }
}

struct AnyEncodable: Encodable {
  let value: any Encodable
  init(_ value: any Encodable) { self.value = value }
  func encode(to encoder: Encoder) throws { try value.encode(to: encoder) }
}
