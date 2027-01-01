import Foundation
import Observation

enum E16EnginePhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case result([E16AnswerLine])
    case permission(IPadScreenFailure)
    /// The server rejected these inputs.
    case invalid([String])
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class E16EngineStore {
    private(set) var phase: E16EnginePhase = .idle

    @ObservationIgnored private let service: any E16EngineService
    @ObservationIgnored private var generation = 0

    nonisolated init(service: any E16EngineService) {
        self.service = service
    }

    func run(_ request: E16Request) async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let lines = try await service.runEngine(request)
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = lines.isEmpty ? .empty : .result(lines)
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

    private static func phase(for error: any Error) -> E16EnginePhase {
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

    /// Clears the answer. The view calls this when the rows change.
    func reset() {
        generation += 1
        phase = .idle
    }
}
