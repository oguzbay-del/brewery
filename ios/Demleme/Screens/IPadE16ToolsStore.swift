import Foundation
import Observation

enum IPadE16ToolsPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case result(IPadToolResult)
    case permission(IPadScreenFailure)
    /// The server rejected these request fields.
    case invalid([String])
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE16ToolsStore {
    private(set) var phase: IPadE16ToolsPhase = .idle

    @ObservationIgnored private let service: any IPadE16ToolsService
    @ObservationIgnored private var generation = 0

    nonisolated init(service: any IPadE16ToolsService) {
        self.service = service
    }

    func run(_ request: IPadToolRequest) async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let result = try await service.run(request)
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = result.isDisplayable ? .result(result) : .empty
        } catch {
            guard current == generation else { return }
            if error is CancellationError {
                phase = .idle
                return
            }
            if case IPadE16ToolsServiceError.invalidFields(let fields) = error {
                phase = .invalid(fields)
                return
            }
            phase = Self.phase(for: error)
        }
    }

    private static func phase(for error: any Error) -> IPadE16ToolsPhase {
        let failure: IPadScreenFailure
        if let serviceError = error as? IPadE16ToolsServiceError,
           serviceError == .noWorkspace {
            failure = .noWorkspace
        } else {
            failure = IPadScreenFailure.from(error)
        }
        switch failure {
        case .signInRequired, .forbidden, .noWorkspace:
            return .permission(failure)
        case .unavailable, .request:
            return .failed(failure)
        }
    }

    /// Clears the answer. The view calls this when the tool or the input changes.
    func reset() {
        generation += 1
        phase = .idle
    }
}
