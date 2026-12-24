import Foundation
import Observation

enum KegAccess: Equatable, Sendable {
    case allowed
    case signInRequired
    case permissionDenied
}

enum KegActionFailure: Equatable, Sendable {
    case signInRequired
    case permissionDenied
    case failed(requestID: String?)
}

@MainActor
@Observable
final class IPadE23ContainerStore {
    private let service: any KegService

    private(set) var state: DeliveryScreenState<[KegContainer]> = .loading
    private(set) var detailState: DeliveryScreenState<KegDetail> = .loading
    private(set) var access: KegAccess = .allowed
    private(set) var actionError: KegActionFailure?
    private(set) var isBusy = false
    private(set) var lastLabel: KegLabel?
    /// The label PDF of `lastLabel`, for the share sheet.
    private(set) var labelFile: ExportFile?

    init(service: any KegService) {
        self.service = service
    }

    func load() async {
        state = .loading
        access = .allowed
        do {
            let kegs = try await service.list(query: nil)
            state = kegs.isEmpty ? .empty : .ready(kegs)
        } catch {
            applyListError(error)
        }
    }

    func loadDetail(id: String) async {
        detailState = .loading
        actionError = nil
        discardLabel()
        do {
            detailState = .ready(try await service.get(id: id))
        } catch {
            applyDetailError(error)
        }
    }

    /// Turns scanned or typed text into a container ID. A UUID is used as it is; other text is
    /// matched against the serial numbers. Returns `nil` when no container matches.
    func resolve(code: String) async -> String? {
        let text = code.trimmingCharacters(in: .whitespacesAndNewlines)
        if UUID(uuidString: text) != nil {
            return text
        }
        let matches = (try? await service.list(query: text)) ?? []
        return matches.first { $0.serialNumber.caseInsensitiveCompare(text) == .orderedSame }?.id
    }

    @discardableResult
    func create(_ request: KegCreateRequest) async -> Bool {
        isBusy = true
        actionError = nil
        defer { isBusy = false }
        do {
            _ = try await service.create(request)
            await load()
            return true
        } catch {
            applyActionError(error)
            return false
        }
    }

    @discardableResult
    func fill(_ request: KegFillRequest) async -> Bool {
        isBusy = true
        actionError = nil
        defer { isBusy = false }
        do {
            _ = try await service.fill(request)
            if let id = request.containerIDs.first {
                detailState = .ready(try await service.get(id: id))
            }
            await load()
            return true
        } catch {
            applyActionError(error)
            return false
        }
    }

    @discardableResult
    func retire(id: String, note: String?) async -> Bool {
        isBusy = true
        actionError = nil
        defer { isBusy = false }
        do {
            _ = try await service.retire(id: id, note: note)
            detailState = .ready(try await service.get(id: id))
            await load()
            return true
        } catch {
            applyActionError(error)
            return false
        }
    }

    @discardableResult
    func printLabel(id: String) async -> Bool {
        isBusy = true
        actionError = nil
        discardLabel()
        defer { isBusy = false }
        do {
            let label = try await service.printLabel(id: id)
            labelFile = try ExportFile.write(label.pdf, name: "label-\(id).pdf")
            lastLabel = label
            return true
        } catch {
            applyActionError(error)
            return false
        }
    }

    /// Removes the last label and its temporary file.
    func discardLabel() {
        labelFile?.remove()
        labelFile = nil
        lastLabel = nil
    }

    private func applyListError(_ error: any Error) {
        _ = applyAccess(error)
        state = .failed(requestID: APIError.unwrap(error)?.requestId)
    }

    private func applyDetailError(_ error: any Error) {
        _ = applyAccess(error)
        detailState = .failed(requestID: APIError.unwrap(error)?.requestId)
    }

    private func applyActionError(_ error: any Error) {
        guard let apiError = APIError.unwrap(error) else {
            actionError = .failed(requestID: nil)
            return
        }
        switch Self.access(for: apiError.status) {
        case .signInRequired:
            access = .signInRequired
            actionError = .signInRequired
        case .permissionDenied:
            access = .permissionDenied
            actionError = .permissionDenied
        case .allowed:
            actionError = .failed(requestID: apiError.requestId)
        }
    }

    private func applyAccess(_ error: any Error) -> Bool {
        guard let apiError = APIError.unwrap(error) else {
            return false
        }
        let mapped = Self.access(for: apiError.status)
        guard mapped != .allowed else {
            return false
        }
        access = mapped
        return true
    }

    static func access(for status: Int) -> KegAccess {
        switch status {
        case 401: .signInRequired
        case 403: .permissionDenied
        default: .allowed
        }
    }
}
