import Foundation
import Observation

/// Form values of a target range. The server validates every value.
struct QualitySpecDraft: Equatable, Sendable {
    /// The parameters of the contract, in the order of the web form.
    static let parameters = ["og", "fg", "abv", "ibu", "color", "ph"]

    /// Why the form cannot be sent.
    enum Issue: Equatable, Sendable {
        case unreadableMinimum
        case unreadableMaximum
        case limitRequired
        case orderInvalid
    }

    var parameter: String
    var minimum = ""
    var maximum = ""
    var notes = ""

    init(parameter: String) {
        self.parameter = parameter
    }

    init(_ range: QualityTargetRange) {
        parameter = range.parameter
        minimum = range.min.map(QualitySpecText.number) ?? ""
        maximum = range.max.map(QualitySpecText.number) ?? ""
        notes = range.notes ?? ""
    }

    /// Display unit of a parameter. The server sets the unit of the range.
    static func unit(_ parameter: String) -> String {
        switch parameter {
        case "og", "fg": "SG"
        case "abv": "%"
        case "ibu": "IBU"
        case "color": "SRM"
        case "ph": "pH"
        default: ""
        }
    }

    var minimumValue: Double? { IPadE21QualityInput.value(minimum, parameter: parameter) }
    var maximumValue: Double? { IPadE21QualityInput.value(maximum, parameter: parameter) }

    /// The first problem of the form, or `nil`. An empty limit is no limit.
    var issue: Issue? {
        if minimum.nonEmpty != nil, minimumValue == nil { return .unreadableMinimum }
        if maximum.nonEmpty != nil, maximumValue == nil { return .unreadableMaximum }
        if minimumValue == nil, maximumValue == nil { return .limitRequired }
        if let low = minimumValue, let high = maximumValue, low > high { return .orderInvalid }
        return nil
    }

    /// The merge patch. `reason` goes only when the server asked for it.
    func fields(reason: String?) -> [String: RecordValue] {
        var fields: [String: RecordValue] = [
            "min": minimumValue.map(RecordValue.number) ?? .null,
            "max": maximumValue.map(RecordValue.number) ?? .null,
            "notes": notes.nonEmpty.map(RecordValue.text) ?? .null,
        ]
        if let reason = reason?.nonEmpty { fields["reason"] = .text(reason) }
        return fields
    }
}

/// How a write of a target range ended.
enum QualitySpecOutcome: Equatable, Sendable {
    case saved
    /// These batches have a result outside the present range, so the server wants a reason.
    case needsReason(batches: [String])
    /// The form is out of date or is not allowed: it closes.
    case closed
    case failed
}

enum QualitySpecNotice: Equatable, Sendable {
    case failed
    case forbidden
    case stale
}

@MainActor
@Observable
final class QualitySpecsStore {
    private(set) var load: DailyLoad<QualitySpecList> = .loading
    private(set) var notice: QualitySpecNotice?
    private(set) var isSaving = false
    /// The server refused a write (403): the screen hides the controls.
    private(set) var isRefused = false
    /// True after a write or a stale answer: the quality of the batch can be different now.
    private(set) var hasChanged = false

    private let batchID: String
    private let service: any QualitySpecsService

    init(batchID: String, service: any QualitySpecsService) {
        self.batchID = batchID
        self.service = service
    }

    func read() async {
        do {
            let list = try await service.list(batchID: batchID)
            guard !Task.isCancelled else { return }
            load = .ready(list)
        } catch {
            if Task.isCancelled || error is CancellationError { return }
            load = .failure(error)
        }
    }

    func clearNotice() {
        notice = nil
    }

    /// Adds a range (`range` is `nil`) or changes `range`.
    func save(_ draft: QualitySpecDraft, range: QualityTargetRange?, reason: String?) async -> QualitySpecOutcome {
        guard case let .ready(list) = load else { return .failed }
        let service = service
        return await write {
            if let range {
                try await service.update(range, draft: draft, reason: reason)
            } else {
                try await service.create(recipeID: list.recipeID, draft: draft)
            }
        }
    }

    func delete(_ range: QualityTargetRange, reason: String?) async -> QualitySpecOutcome {
        let service = service
        return await write { try await service.delete(range, reason: reason) }
    }

    private func write(_ operation: @Sendable () async throws -> Void) async -> QualitySpecOutcome {
        guard !isSaving else { return .failed }
        isSaving = true
        notice = nil
        defer { isSaving = false }
        let response = APIResponseCapture()
        do {
            try await APIClient.capturing(response, operation: operation)
        } catch is CancellationError {
            return .failed
        } catch {
            return await refused(error, body: response.errorBody)
        }
        hasChanged = true
        await read()
        return .saved
    }

    private func refused(_ error: any Error, body: Data?) async -> QualitySpecOutcome {
        if let batches = Self.reasonBatches(body) { return .needsReason(batches: batches) }
        switch APIError.unwrap(error)?.status {
        case 403:
            isRefused = true
            notice = .forbidden
            return .closed
        case 404, 409, 412:
            // Another person changed, added or deleted the range: show the current one.
            notice = .stale
            hasChanged = true
            await read()
            return .closed
        default:
            notice = .failed
            return .failed
        }
    }

    /// The codes of the batches that make a reason necessary; `nil` for another error.
    static func reasonBatches(_ body: Data?) -> [String]? {
        guard let body,
              let object = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
              let errors = object["errors"] as? [[String: Any]],
              let issue = errors.first(where: {
                  $0["field"] as? String == "/reason" && $0["code"] as? String == "required"
              })
        else { return nil }
        let params = issue["params"] as? [String: Any]
        return params?["batches"] as? [String] ?? []
    }
}
