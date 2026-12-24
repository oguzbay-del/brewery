import Foundation
import Observation

/// The server suggestion that the app can offer (E54, K41, K62 and K63). All values come from
/// the server. The iPhone reads it for a batch, the iPad for an equipment profile.
struct CalibrationOffer: Equatable, Sendable {
    let equipmentID: String
    let equipmentVersion: Int64
    let currentPct: Double
    let suggestedPct: Double
    let batchesUsed: Int64
}

/// Whose suggestion to read.
enum CalibrationSubject: Equatable, Sendable {
    case batch(String)
    case equipment(String)
}

/// The `CalibrationSuggestion` answer, as far as the app reads it.
struct CalibrationRead: Equatable, Sendable {
    /// `nil` when the server has no suggestion (`can_suggest` is false).
    var offer: CalibrationOffer?
    /// The efficiency and the version of the profile now. The server also sends them without a
    /// suggestion.
    var currentPct: Double?
    var equipmentVersion: Int64?
}

/// The server operations of the calibration suggestion.
protocol CalibrationSuggestionServicing: Sendable {
    func read(_ subject: CalibrationSubject) async throws -> CalibrationRead
    func mayEditEquipment() async -> Bool
    func apply(_ offer: CalibrationOffer) async throws
}

/// What a screen needs to make its `CalibrationSuggestionModel`.
struct PhoneCalibrationSource {
    let batchID: String
    let service: any CalibrationSuggestionServicing
}

/// The live service: `batch_calibration_suggestion` or `equipment_calibration_suggestion`, and
/// `equipment_update`.
struct LiveCalibrationSuggestionService: CalibrationSuggestionServicing {
    let api: APIClient
    let workspace: WorkspaceResolver

    static let editPermission = "settings.equipment"

    func read(_ subject: CalibrationSubject) async throws -> CalibrationRead {
        let workspaceID = try await requireWorkspace()
        switch subject {
        case let .batch(batchID):
            let output = try await api.client.batch_calibration_suggestion(
                .init(path: .init(workspace_id: workspaceID, id: batchID))
            )
            guard case let .ok(ok) = output else { throw APIError.unexpected(status: 0) }
            return Self.read(try ok.body.json)
        case let .equipment(equipmentID):
            let output = try await api.client.equipment_calibration_suggestion(
                .init(path: .init(workspace_id: workspaceID, id: equipmentID))
            )
            guard case let .ok(ok) = output else { throw APIError.unexpected(status: 0) }
            return Self.read(try ok.body.json)
        }
    }

    func mayEditEquipment() async -> Bool {
        let context = try? await workspace.context()
        return context?.permissions.contains(Self.editPermission) ?? false
    }

    /// `If-Match` carries the version of the suggestion that the user confirmed. The operation
    /// takes no `Idempotency-Key`: a repeat with the old version cannot write again.
    func apply(_ offer: CalibrationOffer) async throws {
        let workspaceID = try await requireWorkspace()
        let patch = Components.Schemas.EquipmentPatch(efficiency_pct: offer.suggestedPct)
        let etag = "\"\(offer.equipmentVersion)\""
        let api = self.api
        // The generated header parameter percent-encodes the value, so the middleware sends the
        // raw entity tag.
        let output = try await APIClient.withHeaders(ifMatch: etag) {
            try await api.client.equipment_update(
                .init(
                    path: .init(workspace_id: workspaceID, id: offer.equipmentID),
                    headers: .init(If_hyphen_Match: etag),
                    body: .application_merge_hyphen_patch_plus_json(patch)
                )
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw CalibrationServiceError.noWorkspace
        }
        return workspaceID
    }

    static func read(_ answer: Components.Schemas.CalibrationSuggestion) -> CalibrationRead {
        var read = CalibrationRead(
            currentPct: answer.current_efficiency_pct,
            equipmentVersion: answer.equipment_version
        )
        if answer.can_suggest,
           let equipmentID = answer.equipment_id,
           let version = answer.equipment_version,
           let current = answer.current_efficiency_pct,
           let suggested = answer.suggested_efficiency_pct {
            read.offer = CalibrationOffer(
                equipmentID: equipmentID,
                equipmentVersion: version,
                currentPct: current,
                suggestedPct: suggested,
                batchesUsed: answer.batches_used
            )
        }
        return read
    }
}

/// What the user must know after an accept action.
enum CalibrationNotice: Equatable, Sendable {
    case updated
    case changed
    case noPermission
    case notSaved

    var textKey: String {
        switch self {
        case .updated: "calibration.updated"
        case .changed: "calibration.changed"
        case .noPermission: "calibration.no_permission"
        case .notSaved: "calibration.not_saved"
        }
    }
}

/// The state of the calibration suggestion on a screen.
@MainActor
@Observable
final class CalibrationSuggestionModel {
    private(set) var offer: CalibrationOffer?
    private(set) var mayEdit = false
    private(set) var notice: CalibrationNotice?
    private(set) var loadFailed = false
    /// True after the first successful read.
    private(set) var hasLoaded = false
    let coordinator = PhoneActionCoordinator()

    @ObservationIgnored let subject: CalibrationSubject
    @ObservationIgnored private let service: any CalibrationSuggestionServicing
    /// True after the server refused a write: no accept action on this screen any more.
    @ObservationIgnored private var refused = false

    init(subject: CalibrationSubject, service: any CalibrationSuggestionServicing) {
        self.subject = subject
        self.service = service
    }

    /// False when there is nothing to show: no section.
    var isVisible: Bool {
        offer != nil || notice != nil || loadFailed
    }

    /// Loads for the screen and for a user refresh.
    func load() async {
        coordinator.cancelConfirmation()
        notice = nil
        await refresh()
    }

    /// Asks the user to confirm the values that are on the screen now.
    func requestAcceptance() {
        guard mayEdit, let offer else { return }
        let id = "calibration-\(offer.equipmentID)-\(offer.equipmentVersion)"
        let title = UiText.text("calibration.confirm_title")
        let message = UiText.text(
            "calibration.confirm_message",
            [
                "current": LiveCalibrationService.percent(offer.currentPct),
                "suggested": LiveCalibrationService.percent(offer.suggestedPct),
            ]
        )
        let errorText: (any Error) -> String = { _ in UiText.text("calibration.not_saved") }
        let write: () async throws -> Void = { [weak self] in await self?.accept(offer) }
        switch subject {
        case .batch:
            // The iPhone batch summary (E15) is the one compact screen with this action.
            coordinator.requestCalibrationAcceptance(
                for: .e15,
                suggestion: PhoneCalibrationSuggestion(id: id, summary: message, canSuggest: true),
                title: title,
                errorText: errorText,
                calibrate: write
            )
        case .equipment:
            coordinator.requestConfirmation(
                id: id, title: title, message: message, errorText: errorText, operation: write
            )
        }
    }

    private func accept(_ confirmed: CalibrationOffer) async {
        notice = nil
        do {
            try await service.apply(confirmed)
            offer = nil
            notice = .updated
            await refresh()
        } catch {
            await recover(from: error, confirmed: confirmed)
        }
    }

    /// Never writes again by itself. A lost answer can hide a saved write, so the screen reads
    /// the profile again and compares the server values.
    private func recover(from error: any Error, confirmed: CalibrationOffer) async {
        switch APIError.unwrap(error)?.status {
        case 403:
            refused = true
            mayEdit = false
            notice = .noPermission
        case 412:
            notice = .changed
            await refresh()
        default:
            guard let read = await refresh(), read.equipmentVersion != confirmed.equipmentVersion else {
                notice = .notSaved
                return
            }
            notice = read.currentPct == confirmed.suggestedPct ? .updated : .changed
        }
    }

    /// Returns `nil` when the read failed. A failed read keeps the values on the screen.
    @discardableResult
    private func refresh() async -> CalibrationRead? {
        do {
            let read = try await service.read(subject)
            let allowed = await service.mayEditEquipment()
            mayEdit = allowed && !refused
            offer = read.offer
            loadFailed = false
            hasLoaded = true
            return read
        } catch is CancellationError {
            return nil
        } catch {
            // Without the permission to read, or without the record, there is nothing to show.
            let status = APIError.unwrap(error)?.status
            if status == 403 || status == 404 {
                offer = nil
                loadFailed = false
            } else {
                loadFailed = true
            }
            return nil
        }
    }
}
