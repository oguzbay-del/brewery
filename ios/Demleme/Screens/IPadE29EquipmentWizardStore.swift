import Foundation
import Observation

struct IPadE29EquipmentWizardContent: Equatable, Sendable {
    let equipment: IPadE29EquipmentSummary?
}

struct IPadE29EquipmentForm: Equatable, Sendable {
    var method: IPadE29EquipmentMethod = .allGrain
    var batchVolume = ""
    var kettleVolume = ""
    var name = ""
    var efficiency = ""

    /// The user's inputs as typed. The server validates ranges and returns the profile.
    var request: IPadE29EquipmentWizardRequest? {
        guard let batch = Self.number(batchVolume), let kettle = Self.number(kettleVolume) else {
            return nil
        }
        let trimmedEfficiency = efficiency.trimmingCharacters(in: .whitespacesAndNewlines)
        var efficiencyValue: Double?
        if !trimmedEfficiency.isEmpty {
            guard let parsed = Self.number(trimmedEfficiency) else { return nil }
            efficiencyValue = parsed
        }
        let trimmedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        return IPadE29EquipmentWizardRequest(
            method: method,
            batchVolumeL: batch,
            kettleVolumeL: kettle,
            name: trimmedName.isEmpty ? nil : trimmedName,
            efficiencyPct: efficiencyValue
        )
    }

    private static func number(_ text: String) -> Double? {
        Double(
            text.trimmingCharacters(in: .whitespacesAndNewlines)
                .replacingOccurrences(of: ",", with: ".")
        )
    }
}

@MainActor
@Observable
final class IPadE29EquipmentWizardStore {
    private(set) var state: DeliveryScreenState<IPadE29EquipmentWizardContent> = .loading
    private(set) var permissionDenied = false

    private let service: any IPadE29EquipmentWizardService

    init(service: any IPadE29EquipmentWizardService) {
        self.service = service
    }

    func load(equipmentID: String?) async {
        permissionDenied = false
        guard let equipmentID else {
            state = .empty
            return
        }
        state = .loading
        do {
            let equipment = try await service.get(id: equipmentID)
            state = .ready(IPadE29EquipmentWizardContent(equipment: equipment))
        } catch {
            map(error)
        }
    }

    func begin() {
        permissionDenied = false
        state = .ready(IPadE29EquipmentWizardContent(equipment: nil))
    }

    func submit(_ request: IPadE29EquipmentWizardRequest) async {
        permissionDenied = false
        state = .loading
        do {
            let equipment = try await service.wizard(request)
            state = .ready(IPadE29EquipmentWizardContent(equipment: equipment))
        } catch {
            map(error)
        }
    }

    private func map(_ error: any Error) {
        if let serviceError = error as? IPadE29EquipmentWizardServiceError {
            switch serviceError {
            case .noWorkspace, .unreadableResponse, .unsupportedMethod:
                state = .failed(requestID: nil)
            }
            return
        }
        if let apiError = APIError.unwrap(error) {
            switch apiError.status {
            case 401, 403:
                permissionDenied = true
            case 404:
                state = .empty
            default:
                state = .failed(requestID: apiError.requestId)
            }
            return
        }
        state = .failed(requestID: nil)
    }
}
