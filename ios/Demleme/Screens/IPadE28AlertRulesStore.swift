import Foundation
import Observation

enum IPadE28AlertRulesFailure: Equatable, Sendable {
    case permission
    case failed(requestID: String?)
}

@MainActor
@Observable
final class IPadE28AlertRulesStore {
    private(set) var state: DeliveryScreenState<[AlertRule]> = .loading
    private(set) var accessDenied = false

    private let service: AlertRulesService

    nonisolated init(service: AlertRulesService) {
        self.service = service
    }

    func load() async {
        state = .loading
        accessDenied = false
        do {
            let rules = try await service.list()
            state = rules.isEmpty ? .empty : .ready(rules)
        } catch {
            apply(error)
        }
    }

    @discardableResult
    func create(_ draft: AlertRuleDraft) async -> Bool {
        do {
            _ = try await service.create(draft)
            await load()
            return true
        } catch {
            apply(error)
            return false
        }
    }

    @discardableResult
    func update(id: String, draft: AlertRuleDraft) async -> Bool {
        do {
            _ = try await service.update(id: id, draft: draft)
            await load()
            return true
        } catch {
            apply(error)
            return false
        }
    }

    @discardableResult
    func delete(id: String) async -> Bool {
        do {
            try await service.delete(id: id)
            await load()
            return true
        } catch {
            apply(error)
            return false
        }
    }

    private func apply(_ error: any Error) {
        let apiError = APIError.unwrap(error)
        switch Self.mapFailure(status: apiError?.status, requestID: apiError?.requestId) {
        case .permission:
            accessDenied = true
            state = .empty
        case let .failed(requestID):
            state = .failed(requestID: requestID)
        }
    }

    nonisolated static func mapFailure(
        status: Int?,
        requestID: String?
    ) -> IPadE28AlertRulesFailure {
        guard let status else {
            return .failed(requestID: requestID)
        }
        switch status {
        case 401, 403:
            return .permission
        default:
            return .failed(requestID: requestID)
        }
    }
}
