import Foundation
import Observation

enum IPadE08SettingsPhase: Equatable, Sendable {
    case loading
    case ready(IPadE08Settings)
    case denied
    case failed
}

enum IPadE08SettingsNotice: Equatable, Sendable {
    case saving
    case saved
    /// `412`: the current values are loaded; the user chooses again.
    case changedElsewhere
    case denied
    case failed
}

/// A choice that did not get an answer. The user can send it again.
struct IPadE08Change: Equatable, Sendable {
    let unit: IPadE08Unit
    let value: String?
}

@MainActor
@Observable
final class IPadE08SettingsStore {
    private(set) var phase: IPadE08SettingsPhase = .loading
    private(set) var notice: IPadE08SettingsNotice?
    private(set) var unsaved: IPadE08Change?

    @ObservationIgnored private let service: any IPadE08SettingsService

    init(service: any IPadE08SettingsService) {
        self.service = service
    }

    func load() async {
        phase = .loading
        do {
            phase = .ready(try await service.settings())
        } catch {
            let status = APIError.unwrap(error)?.status
            phase = status == 401 || status == 403 ? .denied : .failed
        }
    }

    /// The value on screen: the unsaved choice, or else the stored one.
    func value(of unit: IPadE08Unit) -> String? {
        if let unsaved, unsaved.unit == unit { return unsaved.value }
        guard case let .ready(settings) = phase else { return nil }
        return settings.values[unit.rawValue]
    }

    func save(_ change: IPadE08Change) async {
        guard notice != .saving, case let .ready(settings) = phase else { return }
        notice = .saving
        unsaved = change
        do {
            phase = .ready(try await service.update(change.unit, value: change.value, etag: settings.etag))
            unsaved = nil
            notice = .saved
        } catch {
            switch APIError.unwrap(error)?.status {
            case 412:
                unsaved = nil
                await load()
                notice = .changedElsewhere
            case 401, 403:
                unsaved = nil
                notice = .denied
            default:
                notice = .failed
            }
        }
    }
}
