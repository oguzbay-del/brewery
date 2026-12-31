import Foundation
import Observation

/// The parameters that a recipe can have a target range for, in the order of the web form.
enum QualityParameter {
    static let all = ["og", "fg", "abv", "ibu", "color", "ph"]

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
}

/// The typed fields of the target range form.
struct IPadE21SpecDraft: Equatable {
    var parameter: String
    var minimum = ""
    var maximum = ""
    var notes = ""

    enum Problem: Error, Equatable {
        /// The text of the field `min` or `max` is not a number.
        case unreadable(field: String)
        case limitRequired
        case orderInvalid
        case notesTooLong
    }

    /// The limit of the server, in Unicode scalars.
    static let notesLimit = 2000

    init(parameter: String) {
        self.parameter = parameter
    }

    init(spec: QualitySpec, locale: Locale = .current) {
        parameter = spec.parameter
        minimum = spec.minimum.map { Self.text($0, locale: locale) } ?? ""
        maximum = spec.maximum.map { Self.text($0, locale: locale) } ?? ""
        notes = spec.notes ?? ""
    }

    /// The server checks the bounds of each parameter.
    func values(locale: Locale = .current) throws(Problem) -> QualitySpecValues {
        let low = try limit(minimum, field: "min", locale: locale)
        let high = try limit(maximum, field: "max", locale: locale)
        if low == nil, high == nil { throw .limitRequired }
        if let low, let high, low > high { throw .orderInvalid }
        let note = notes.trimmingCharacters(in: .whitespacesAndNewlines)
        if note.unicodeScalars.count > Self.notesLimit { throw .notesTooLong }
        return QualitySpecValues(minimum: low, maximum: high, notes: note.isEmpty ? nil : note)
    }

    private func limit(_ text: String, field: String, locale: Locale) throws(Problem) -> Double? {
        if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return nil }
        guard let value = IPadE21QualityInput.value(text, parameter: parameter, locale: locale) else {
            throw .unreadable(field: field)
        }
        return value
    }

    /// Keeps all the digits of the stored value, so a save without a change does not round it.
    static func text(_ value: Double, locale: Locale = .current) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.locale = locale
        formatter.usesGroupingSeparator = false
        formatter.maximumFractionDigits = 10
        return formatter.string(from: NSNumber(value: value)) ?? String(value)
    }
}

@MainActor
@Observable
final class IPadE21SpecStore {
    /// `nil`: the user cannot change the target ranges, or they did not load.
    private(set) var ranges: QualitySpecSet?
    private(set) var noticeKey: String?
    /// The last read of the ranges failed. The screen offers to read them again.
    private(set) var loadFailed = false
    /// After a save that closes the form, it stays `true` until `formClosed()`.
    private(set) var isSaving = false
    private var refused = false

    private let batchID: String
    private let service: any IPadE21SpecService

    init(batchID: String, service: any IPadE21SpecService) {
        self.batchID = batchID
        self.service = service
    }

    /// The parameters that do not have a range yet.
    var freeParameters: [String] {
        guard let ranges else { return [] }
        return QualityParameter.all.filter { parameter in !ranges.specs.contains { $0.parameter == parameter } }
    }

    func spec(for parameter: String) -> QualitySpec? {
        ranges?.specs.first { $0.parameter == parameter }
    }

    func load() async {
        guard !refused else { return }
        do {
            ranges = try await service.load(batchID: batchID)
            loadFailed = false
        } catch {
            ranges = nil
            loadFailed = true
        }
    }

    func formOpened() {
        noticeKey = nil
    }

    func formClosed() {
        isSaving = false
    }

    /// Adds a range, or changes `editing`. Returns `false` when the form must stay open.
    func save(_ values: QualitySpecValues, parameter: String, editing: QualitySpec?) async -> Bool {
        guard !isSaving, let recipeID = ranges?.recipeID else { return false }
        let service = service
        let close = await write {
            if let editing {
                try await service.update(editing, values: values)
            } else {
                try await service.create(recipeID: recipeID, parameter: parameter, values: values)
            }
        }
        if !close { isSaving = false }
        return close
    }

    func delete(_ spec: QualitySpec) async {
        let service = service
        guard !isSaving else { return }
        _ = await write { try await service.delete(spec) }
        isSaving = false
    }

    private func write(_ operation: @Sendable () async throws -> Void) async -> Bool {
        isSaving = true
        noticeKey = nil
        do {
            try await operation()
            await load()
            return true
        } catch {
            switch APIError.unwrap(error)?.status {
            case 403:
                refused = true
                ranges = nil
                noticeKey = "e21.quality.spec.save_forbidden"
                return true
            case 404, 409, 412:
                // Another person changed, added or deleted the range: show the current one.
                noticeKey = "e21.quality.spec.stale"
                await load()
                return true
            default:
                noticeKey = "e21.quality.spec.save_failed"
                return false
            }
        }
    }
}
