import Foundation
import Observation

struct IPadE29EquipmentQuestion: Identifiable, Equatable, Sendable {
    let id: String
    let catalogKey: String
}

struct IPadE29EquipmentWizardContent: Equatable, Sendable {
    let questions: [IPadE29EquipmentQuestion]
    let equipment: IPadE29EquipmentSummary?
}

@MainActor
@Observable
final class IPadE29EquipmentWizardStore {
    private(set) var state: DeliveryScreenState<IPadE29EquipmentWizardContent> = .loading
    private(set) var permissionDenied = false

    private let service: any IPadE29EquipmentWizardService

    static let questions: [IPadE29EquipmentQuestion] = [
        IPadE29EquipmentQuestion(
            id: "batch_volume_l",
            catalogKey: "e29.question.batch_volume_l"
        ),
        IPadE29EquipmentQuestion(
            id: "heating_type",
            catalogKey: "e29.question.heating_type"
        ),
        IPadE29EquipmentQuestion(
            id: "cooling_type",
            catalogKey: "e29.question.cooling_type"
        ),
        IPadE29EquipmentQuestion(
            id: "vessel_count",
            catalogKey: "e29.question.vessel_count"
        ),
    ]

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
            state = .ready(
                IPadE29EquipmentWizardContent(
                    questions: Self.questions,
                    equipment: equipment
                )
            )
        } catch {
            map(error)
        }
    }

    func begin() {
        permissionDenied = false
        state = .ready(
            IPadE29EquipmentWizardContent(
                questions: Self.questions,
                equipment: nil
            )
        )
    }

    func submit(answers: [String: String]) async {
        permissionDenied = false
        state = .loading
        do {
            var filtered: [String: String] = [:]
            for (key, value) in answers {
                if !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    filtered[key] = value
                }
            }
            let request = IPadE29EquipmentWizardRequest(answers: filtered)
            let plan = try await service.wizard(request)
            let created = try await service.create(plan)
            let equipment = try await service.get(id: created.id)
            state = .ready(
                IPadE29EquipmentWizardContent(
                    questions: Self.questions,
                    equipment: equipment
                )
            )
        } catch {
            map(error)
        }
    }

    private func map(_ error: any Error) {
        if let serviceError = error as? IPadE29EquipmentWizardServiceError {
            switch serviceError {
            case .unauthorized, .forbidden:
                permissionDenied = true
            case .notFound:
                state = .empty
            case .noWorkspace, .unreadableResponse:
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
