import Foundation

/// Checklists to fill (E89), as the server sends them.
struct ChecklistTask: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let templateName: String
    let subject: String?
    let dueAt: String
    let overdue: Bool
    let runId: String?
    let version: Int
}

struct ChecklistRunStep: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let kind: String
    let prompt: String
    let required: Bool
    let minValue: Double?
    let maxValue: Double?
    let options: [String]
    var checked: Bool?
    var number: Double?
    var text: String?
    var attachmentId: String?
    var deviationSuggested: Bool = false
}

struct ChecklistRun: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let templateName: String
    let status: String
    let subject: String?
    let version: Int
    let instructionTitle: String?
    let instructionVersionNo: Int?
    /// Empty in the list.
    let steps: [ChecklistRunStep]

    var isOpen: Bool { status == "in_progress" }
}

struct ChecklistWork: Equatable, Sendable {
    var tasks: [ChecklistTask] = []
    var runs: [ChecklistRun] = []
    var templates: [ChecklistTemplate] = []
}

/// The values of one step on the screen.
struct ChecklistAnswerDraft: Equatable, Sendable {
    var checked = false
    /// A number, a choice or a signature name.
    var text = ""
    var attachmentID: String?

    init(_ step: ChecklistRunStep) {
        checked = step.checked ?? false
        text = step.number.map { PurchasingFormat.input($0) } ?? step.text ?? ""
        attachmentID = step.attachmentId
    }
}

/// One answer that goes to the server. All values empty clears the answer.
struct ChecklistAnswerValue: Equatable, Sendable {
    let stepID: String
    var checked: Bool?
    var number: Double?
    var text: String?
    var attachmentID: String?

    init(step: ChecklistRunStep, draft: ChecklistAnswerDraft) {
        stepID = step.id
        switch step.kind {
        case "checkbox": checked = draft.checked
        case "number": number = DailyInput.number(draft.text)
        case "photo": attachmentID = draft.attachmentID
        default: text = draft.text.nonEmpty
        }
    }
}

enum ChecklistPermission {
    /// As the server: the view right, and the manage right or a right to do some work.
    static func canFill(_ permissions: Set<String>) -> Bool {
        guard permissions.contains("checklists.view") else { return false }
        return permissions.contains("checklists.manage")
            || permissions.contains { $0 != "reports.export" && !$0.hasSuffix(".view") }
    }
}
