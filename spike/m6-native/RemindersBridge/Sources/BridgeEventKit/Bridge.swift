import EventKit
import Foundation
import BridgeProtocol

/// One event store per process; every EventKit call goes through this actor.
public actor Bridge {
  private let store = EKEventStore()
  private let appVersion: String
  public static let protocolVersion = 1

  public init(appVersion: String) { self.appVersion = appVersion }

  public func handle(_ request: Request) async -> Reply {
    do {
      switch request.method {
      case .ping:
        return .success(id: request.id, result: PingResult(protocol: Self.protocolVersion, app: appVersion, access: accessState()))
      case .requestAccess:
        return .success(id: request.id, result: ["access": try await requestAccess()])
      case .lists:
        try requireAccess()
        return .success(id: request.id, result: reminderLists())
      case .create(let params):
        try requireAccess()
        return .success(id: request.id, result: try create(params))
      case .inspect(let params):
        try requireAccess()
        guard params.items.count <= 50 else { throw BridgeError(code: .badRequest, message: "inspect takes at most 50 items") }
        return .success(id: request.id, result: params.items.map(inspect))
      case .find(let params):
        try requireAccess()
        return .success(id: request.id, result: try await find(params))
      }
    } catch let error as BridgeError {
      return .failure(id: request.id, error)
    } catch {
      return .failure(id: request.id, BridgeError(code: .noStore, message: error.localizedDescription))
    }
  }

  private func accessState() -> String {
    switch EKEventStore.authorizationStatus(for: .reminder) {
    case .fullAccess: return "granted"
    case .denied, .restricted: return "denied"
    case .writeOnly: return "write-only"
    default: return "not-determined"
    }
  }

  private func requireAccess() throws {
    guard accessState() == "granted" else { throw BridgeError(code: .accessDenied, message: "Reminders access is \(accessState()); allow it in System Settings, Privacy & Security, Reminders") }
  }

  /// The only method that may show the system prompt.
  private func requestAccess() async throws -> String {
    let granted = try await store.requestFullAccessToReminders()
    return granted ? "granted" : "denied"
  }

  private func reminderLists() -> [ReminderList] {
    store.calendars(for: .reminder).map {
      ReminderList(id: $0.calendarIdentifier, title: $0.title, source: $0.source.title, writable: $0.allowsContentModifications)
    }
  }

  private func create(_ p: CreateParams) throws -> CreatedItem {
    let calendar: EKCalendar
    if let id = p.listId {
      guard let found = store.calendar(withIdentifier: id) else { throw BridgeError(code: .notFound, message: "no reminder list with that id") }
      calendar = found
    } else {
      guard let fallback = store.defaultCalendarForNewReminders() else { throw BridgeError(code: .noStore, message: "no default reminder list") }
      calendar = fallback
    }
    guard calendar.allowsContentModifications else { throw BridgeError(code: .badRequest, message: "that list is read-only") }
    let reminder = EKReminder(eventStore: store)
    reminder.calendar = calendar
    reminder.title = p.title
    reminder.notes = p.notes
    if let due = p.due {
      let parts = due.split(separator: "-").compactMap { Int($0) }
      guard parts.count == 3 else { throw BridgeError(code: .badRequest, message: "due must be YYYY-MM-DD") }
      reminder.dueDateComponents = DateComponents(calendar: .current, year: parts[0], month: parts[1], day: parts[2])
    }
    if let priority = p.priority { reminder.priority = [1: 1, 2: 5, 3: 9][priority] ?? 0 }
    try store.save(reminder, commit: true)
    return CreatedItem(id: reminder.calendarItemIdentifier, externalId: reminder.calendarItemExternalIdentifier, listId: calendar.calendarIdentifier)
  }

  private func inspect(_ ref: ItemRef) -> InspectItem {
    if let item = store.calendarItem(withIdentifier: ref.id) as? EKReminder {
      return .found(completed: item.isCompleted, listId: item.calendar.calendarIdentifier)
    }
    if let externalId = ref.externalId {
      let candidates = store.calendarItems(withExternalIdentifier: externalId).compactMap { $0 as? EKReminder }
      let match = candidates.first { ref.listId == nil || $0.calendar.calendarIdentifier == ref.listId } ?? candidates.first
      if let match { return .relinked(id: match.calendarItemIdentifier) }
    }
    return .missing
  }

  private func find(_ p: FindParams) async throws -> [FoundItem] {
    let calendars = p.listIds.map { ids in store.calendars(for: .reminder).filter { ids.contains($0.calendarIdentifier) } }
    let predicate = store.predicateForReminders(in: calendars)
    let reminders: [EKReminder] = await withCheckedContinuation { continuation in
      store.fetchReminders(matching: predicate) { continuation.resume(returning: $0 ?? []) }
    }
    return reminders.compactMap { reminder in
      guard let last = reminder.notes?.split(separator: "\n").last.map(String.init),
            p.urlPrefixes.contains(where: { last.hasPrefix($0) }) else { return nil }
      return FoundItem(id: reminder.calendarItemIdentifier, externalId: reminder.calendarItemExternalIdentifier,
                       listId: reminder.calendar.calendarIdentifier, title: reminder.title ?? "", url: last)
    }
  }
}
