import Foundation

/// Checklist templates and triggers (E88), as the server sends them.
struct ChecklistStepRecord: Decodable, Equatable, Sendable {
    let kind: String
    let prompt: String
    let required: Bool?
    let minValue: Double?
    let maxValue: Double?
    let options: [String]?
}

struct ChecklistTemplate: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let code: String
    let name: String
    let description: String?
    let instructionId: String?
    let active: Bool
    let version: Int
    let steps: [ChecklistStepRecord]
}

struct ChecklistTrigger: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let templateId: String
    let name: String
    let triggerKind: String
    let eventType: String?
    let startsAt: String?
    let recurrenceUnit: String?
    let recurrenceInterval: Int?
    let active: Bool
    let version: Int
}

enum ChecklistStepKind {
    static let all = ["checkbox", "number", "choice", "photo", "signature"]
}

enum ChecklistEventType {
    static let all = ["before_fill", "vehicle_departure", "keg_wash", "service_visit"]
}

enum ChecklistRecurrence {
    static let units = ["day", "week", "month"]
}

enum ChecklistDate {
    static func date(_ text: String?) -> Date? {
        guard let text else { return nil }
        let formatter = ISO8601DateFormatter()
        if let date = formatter.date(from: text) { return date }
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.date(from: text)
    }

    static func string(_ date: Date) -> String {
        ISO8601DateFormatter().string(from: date)
    }

    static func shown(_ text: String?) -> String {
        guard let text else { return "-" }
        return date(text)?.formatted(date: .abbreviated, time: .shortened) ?? text
    }
}

struct ChecklistStepDraft: Equatable, Identifiable, Sendable {
    let id = UUID()
    var kind = "checkbox"
    var prompt = ""
    var required = true
    var minValue = ""
    var maxValue = ""
    /// One option on each line.
    var options = ""

    init() {}

    init(_ step: ChecklistStepRecord) {
        kind = step.kind
        prompt = step.prompt
        required = step.required ?? true
        minValue = step.minValue.map { PurchasingFormat.input($0) } ?? ""
        maxValue = step.maxValue.map { PurchasingFormat.input($0) } ?? ""
        options = (step.options ?? []).joined(separator: "\n")
    }

    var optionList: [String] {
        guard kind == "choice" else { return [] }
        return options.split(separator: "\n").compactMap { String($0).nonEmpty?.cleaned }
    }

    var minimum: Double? { kind == "number" ? DailyInput.amount(minValue) : nil }
    var maximum: Double? { kind == "number" ? DailyInput.amount(maxValue) : nil }

    var isComplete: Bool {
        guard !prompt.cleaned.isEmpty else { return false }
        switch kind {
        case "number": return !DailyInput.isUnreadableAmount(minValue) && !DailyInput.isUnreadableAmount(maxValue)
        case "choice": return !optionList.isEmpty
        default: return true
        }
    }
}

struct ChecklistTemplateDraft: Equatable, Sendable {
    var code = ""
    var name = ""
    var description = ""
    var active = true
    var steps = [ChecklistStepDraft()]

    init() {}

    init(_ template: ChecklistTemplate) {
        code = template.code
        name = template.name
        description = template.description ?? ""
        active = template.active
        steps = template.steps.map { ChecklistStepDraft($0) }
    }

    var isComplete: Bool {
        !code.cleaned.isEmpty && !name.cleaned.isEmpty && !steps.isEmpty && steps.count <= 200
            && steps.allSatisfy(\.isComplete)
    }
}

struct ChecklistTriggerDraft: Equatable, Sendable {
    var name = ""
    var kind = "schedule"
    var eventType = "before_fill"
    var startsAt = Date()
    /// Empty: one time.
    var unit = ""
    var interval = "1"
    var active = true

    init() {}

    init(_ trigger: ChecklistTrigger) {
        name = trigger.name
        kind = trigger.triggerKind
        eventType = trigger.eventType ?? "before_fill"
        startsAt = ChecklistDate.date(trigger.startsAt) ?? Date()
        unit = trigger.recurrenceUnit ?? ""
        interval = trigger.recurrenceInterval.map { String($0) } ?? "1"
        active = trigger.active
    }

    var isComplete: Bool {
        guard !name.cleaned.isEmpty else { return false }
        if kind == "event" || unit.isEmpty { return true }
        return (1...365).contains(Int(interval.cleaned) ?? 0)
    }
}
