import Foundation
import Observation

/// State of one write from a record form. The form stays open after a failure.
@MainActor
@Observable
final class RecordWriter {
    private(set) var isSaving = false
    private(set) var failure: TankWriteFailure?

    /// Runs `write`. Returns `true` when the server took it.
    func run(_ write: @Sendable () async throws -> Void) async -> Bool {
        guard !isSaving else { return false }
        isSaving = true
        failure = nil
        defer { isSaving = false }
        let response = APIResponseCapture()
        do {
            try await APIClient.capturing(response, operation: write)
            return true
        } catch is CancellationError {
            return false
        } catch {
            failure = TankWriteFailure.from(error, body: response.errorBody)
            return false
        }
    }
}

/// The message of a refused or unanswered record write.
enum RecordFailureText {
    /// Field issue codes that have their own text.
    private static let codeKeys = [
        "vessel_occupied": "record.delete_vessel_occupied",
        "taken": "record.edit_taken",
    ]

    static func saving(_ failure: TankWriteFailure, locale: KatalogLocale = .device) -> String {
        RecordText.text(
            key(failure, denied: "record.edit_denied", failed: "record.edit_failed"),
            locale: locale
        )
    }

    static func deleting(_ failure: TankWriteFailure, locale: KatalogLocale = .device) -> String {
        RecordText.text(
            key(failure, denied: "record.delete_denied", failed: "record.delete_failed"),
            locale: locale
        )
    }

    private static func key(_ failure: TankWriteFailure, denied: String, failed: String) -> String {
        if let known = failure.codes.compactMap({ codeKeys[$0] }).first { return known }
        switch failure.status {
        case 401, 403: return denied
        case 409, 412: return "record.stale"
        case 400, 422: return "record.edit_invalid"
        default: return failed
        }
    }
}

/// Load state of one record screen.
@MainActor
@Observable
final class RecordLoader<Value: Equatable & Sendable> {
    private(set) var load: DailyLoad<Value> = .loading

    /// Keeps the old value on screen while it reads again.
    func run(_ read: @Sendable () async throws -> Value) async {
        do {
            let value = try await read()
            // A cancelled read must not replace the values of a newer one.
            guard !Task.isCancelled else { return }
            load = .ready(value)
        } catch {
            if Task.isCancelled || error is CancellationError { return }
            load = .failure(error)
        }
    }
}
