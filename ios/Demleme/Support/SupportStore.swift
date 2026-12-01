import Foundation
import Observation

enum SupportFailure: Equatable, Sendable {
    case unauthenticated(requestID: String?)
    case forbidden(requestID: String?)
    case unavailable(requestID: String?)

    init(error: any Error) {
        guard let apiError = APIError.unwrap(error),
              case let .problem(code, _, requestID, _) = apiError else {
            self = .unavailable(requestID: nil)
            return
        }
        switch code {
        case "unauthenticated":
            self = .unauthenticated(requestID: requestID)
        case "forbidden":
            self = .forbidden(requestID: requestID)
        default:
            self = .unavailable(requestID: requestID)
        }
    }
}

@MainActor
@Observable
final class SupportStore {
    enum Phase: Equatable {
        case idle
        case loading
        case empty
        case ready([SupportRequest])
        case failed(SupportFailure)
    }

    private let service: SupportService
    private(set) var phase: Phase = .idle
    private(set) var detail: SupportRequestDetail?
    private(set) var actionFailure: SupportFailure?
    private(set) var selectedRequestID: UUID?
    private(set) var isSaving = false

    init(service: SupportService) {
        self.service = service
    }

    func load() async {
        phase = .loading
        detail = nil
        actionFailure = nil
        do {
            let requests = try await service.listRequests()
            phase = requests.isEmpty ? .empty : .ready(requests)
            if let id = selectedRequestID, requests.contains(where: { $0.id == id }) {
                await select(id)
            } else {
                selectedRequestID = requests.first?.id
                if let id = selectedRequestID { await select(id) }
            }
        } catch {
            phase = .failed(SupportFailure(error: error))
        }
    }

    func select(_ id: UUID?) async {
        selectedRequestID = id
        guard let id else {
            detail = nil
            return
        }
        actionFailure = nil
        do {
            detail = try await service.getRequest(id: id)
        } catch {
            detail = nil
            actionFailure = SupportFailure(error: error)
        }
    }

    func create(_ draft: NewSupportRequest) async -> Bool {
        guard !isSaving, Self.validates(draft: draft) else { return false }
        isSaving = true
        actionFailure = nil
        do {
            let created = try await service.createRequest(draft)
            detail = created
            selectedRequestID = created.request.id
            var requests = readyRequests()
            requests.removeAll { $0.id == created.request.id }
            requests.insert(created.request, at: 0)
            phase = .ready(requests)
            isSaving = false
            return true
        } catch {
            actionFailure = SupportFailure(error: error)
            isSaving = false
            return false
        }
    }

    func reply(body: String) async -> Bool {
        guard !isSaving, body.trimmingCharacters(in: .whitespacesAndNewlines).count > 0,
              let current = detail else {
            return false
        }
        isSaving = true
        actionFailure = nil
        do {
            let message = try await service.addMessage(to: current.request.id, body: body)
            let updated = SupportRequest(
                id: current.request.id,
                publicNumber: current.request.publicNumber,
                topic: current.request.topic,
                title: current.request.title,
                status: "open",
                relatedRecordKind: current.request.relatedRecordKind,
                relatedRecordID: current.request.relatedRecordID,
                previousRequestID: current.request.previousRequestID,
                createdAt: current.request.createdAt,
                updatedAt: Date(),
                version: current.request.version + 1
            )
            detail = SupportRequestDetail(request: updated, messages: current.messages + [message])
            replace(updated)
            isSaving = false
            return true
        } catch {
            actionFailure = SupportFailure(error: error)
            isSaving = false
            return false
        }
    }

    func resolve() async {
        guard !isSaving, let id = detail?.request.id else { return }
        isSaving = true
        actionFailure = nil
        do {
            let resolved = try await service.resolveRequest(id: id)
            detail = resolved
            replace(resolved.request)
            isSaving = false
        } catch {
            actionFailure = SupportFailure(error: error)
            isSaving = false
        }
    }

    func requests(matching query: String) -> [SupportRequest] {
        let requests = readyRequests()
        let query = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else { return requests }
        return requests.filter {
            $0.title.localizedCaseInsensitiveContains(query)
                || "#\($0.publicNumber)".localizedCaseInsensitiveContains(query)
                || $0.topic.localizedCaseInsensitiveContains(query)
        }
    }

    static func validates(draft: NewSupportRequest) -> Bool {
        let title = draft.title.trimmingCharacters(in: .whitespacesAndNewlines)
        let body = draft.body.trimmingCharacters(in: .whitespacesAndNewlines)
        let validTopics = ["account", "subscription", "recipes", "device", "other"]
        return validTopics.contains(draft.topic)
            && (1 ... 200).contains(title.count)
            && !body.isEmpty
            && draft.body.count <= 20_000
    }

    private func readyRequests() -> [SupportRequest] {
        if case let .ready(requests) = phase { return requests }
        return []
    }

    private func replace(_ request: SupportRequest) {
        guard case let .ready(requests) = phase else { return }
        phase = .ready(requests.map { $0.id == request.id ? request : $0 })
    }
}
