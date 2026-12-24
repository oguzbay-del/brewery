import Foundation
import Observation

/// The server suggestion that the iPhone can offer (E54, K41 and K62). All values come from the
/// server.
struct PhoneCalibrationOffer: Equatable, Sendable {
    let equipmentID: String
    let equipmentVersion: Int64
    let currentPct: Double
    let suggestedPct: Double
    let batchesUsed: Int64
}

/// The `batch_calibration_suggestion` answer, as far as the iPhone reads it.
struct PhoneCalibrationRead: Equatable, Sendable {
    /// `nil` when the server has no suggestion (`can_suggest` is false).
    var offer: PhoneCalibrationOffer?
    /// The efficiency and the version of the profile now. The server also sends them without a
    /// suggestion.
    var currentPct: Double?
    var equipmentVersion: Int64?
}

/// The server operations of the calibration suggestion of one batch.
protocol PhoneCalibrationServicing: Sendable {
    func read(batchID: String) async throws -> PhoneCalibrationRead
    func mayEditEquipment() async -> Bool
    func apply(_ offer: PhoneCalibrationOffer) async throws
}

/// What a screen needs to make its `PhoneCalibrationModel`.
struct PhoneCalibrationSource {
    let batchID: String
    let service: any PhoneCalibrationServicing
}

/// The live service: `batch_calibration_suggestion` and `equipment_update`.
struct LivePhoneCalibrationService: PhoneCalibrationServicing {
    let api: APIClient
    let workspace: WorkspaceResolver

    static let editPermission = "settings.equipment"

    func read(batchID: String) async throws -> PhoneCalibrationRead {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let output = try await api.client.batch_calibration_suggestion(
            .init(path: .init(workspace_id: workspaceID, id: batchID))
        )
        guard case let .ok(ok) = output else { throw APIError.unexpected(status: 0) }
        return Self.read(try ok.body.json)
    }

    func mayEditEquipment() async -> Bool {
        let context = try? await workspace.context()
        return context?.permissions.contains(Self.editPermission) ?? false
    }

    /// `If-Match` carries the version of the suggestion that the user confirmed. The operation
    /// takes no `Idempotency-Key`: a repeat with the old version cannot write again.
    func apply(_ offer: PhoneCalibrationOffer) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let patch = Components.Schemas.EquipmentPatch(efficiency_pct: offer.suggestedPct)
        let output = try await api.client.equipment_update(
            .init(
                path: .init(workspace_id: workspaceID, id: offer.equipmentID),
                headers: .init(If_hyphen_Match: "\"\(offer.equipmentVersion)\""),
                body: .application_merge_hyphen_patch_plus_json(patch)
            )
        )
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
    }

    static func read(_ answer: Components.Schemas.CalibrationSuggestion) -> PhoneCalibrationRead {
        var read = PhoneCalibrationRead(
            currentPct: answer.current_efficiency_pct,
            equipmentVersion: answer.equipment_version
        )
        if answer.can_suggest,
           let equipmentID = answer.equipment_id,
           let version = answer.equipment_version,
           let current = answer.current_efficiency_pct,
           let suggested = answer.suggested_efficiency_pct {
            read.offer = PhoneCalibrationOffer(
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
enum PhoneCalibrationNotice: Equatable, Sendable {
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

/// The state of the calibration suggestion in the batch summary.
@MainActor
@Observable
final class PhoneCalibrationModel {
    private(set) var offer: PhoneCalibrationOffer?
    private(set) var mayEdit = false
    private(set) var notice: PhoneCalibrationNotice?
    private(set) var loadFailed = false
    let coordinator = PhoneActionCoordinator()

    @ObservationIgnored private let batchID: String
    @ObservationIgnored private let service: any PhoneCalibrationServicing
    /// True after the server refused a write: no accept action on this screen any more.
    @ObservationIgnored private var refused = false

    init(batchID: String, service: any PhoneCalibrationServicing) {
        self.batchID = batchID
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
        coordinator.requestCalibrationAcceptance(
            for: .e15,
            suggestion: PhoneCalibrationSuggestion(
                id: "calibration-\(offer.equipmentID)-\(offer.equipmentVersion)",
                summary: UiText.text(
                    "calibration.confirm_message",
                    [
                        "current": LiveCalibrationService.percent(offer.currentPct),
                        "suggested": LiveCalibrationService.percent(offer.suggestedPct),
                    ]
                ),
                canSuggest: true
            ),
            title: UiText.text("calibration.confirm_title"),
            errorText: { _ in UiText.text("calibration.not_saved") },
            calibrate: { [weak self] in await self?.accept(offer) }
        )
    }

    private func accept(_ confirmed: PhoneCalibrationOffer) async {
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
    private func recover(from error: any Error, confirmed: PhoneCalibrationOffer) async {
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
    private func refresh() async -> PhoneCalibrationRead? {
        do {
            let read = try await service.read(batchID: batchID)
            let allowed = await service.mayEditEquipment()
            mayEdit = allowed && !refused
            offer = read.offer
            loadFailed = false
            return read
        } catch is CancellationError {
            return nil
        } catch {
            // Without the permission to read, or without the batch, there is nothing to show.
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
