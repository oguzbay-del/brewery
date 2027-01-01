import Foundation

/// A value of a tool body. It holds what the user typed; there is no calculation.
indirect enum E16Value: Equatable, Sendable {
    case number(Double)
    case text(String)
    case flag(Bool)
    case list([E16Value])
    case object([String: E16Value])

    /// The value in the form that the generated client encodes.
    var raw: any Sendable {
        switch self {
        case .number(let value): return value
        case .text(let value): return value
        case .flag(let value): return value
        case .list(let items):
            let list: [(any Sendable)?] = items.map { $0.raw }
            return list
        case .object(let members):
            let object: [String: (any Sendable)?] = members.mapValues { $0.raw }
            return object
        }
    }

    /// Sets a value at a dotted path (`lab.moisture_pct`).
    static func set(_ value: E16Value, at path: String, in object: inout [String: E16Value]) {
        guard let dot = path.firstIndex(of: ".") else {
            object[path] = value
            return
        }
        let head = String(path[..<dot])
        var child: [String: E16Value] = [:]
        if case .object(let members)? = object[head] { child = members }
        set(value, at: String(path[path.index(after: dot)...]), in: &child)
        object[head] = .object(child)
    }
}

/// One tool call.
struct E16Request: Equatable, Sendable {
    let tool: E16EngineTool
    let body: [String: E16Value]
}

/// Why the device does not send an input.
enum E16InputProblem: Equatable, Sendable {
    case required
    case notANumber
}

/// One row of a list field.
struct E16Row: Identifiable, Equatable, Sendable {
    let id: Int
    var texts: [String: String] = [:]
    var choices: [String: String] = [:]
}

/// The typed input of one tool. The view keeps it as form state.
struct E16Draft: Equatable, Sendable {
    /// The longest list that the server accepts.
    static let maxRows = 50

    let tool: E16EngineTool
    var texts: [String: String] = [:]
    var choices: [String: String] = [:]
    var flags: [String: Bool] = [:]
    var rows: [String: [E16Row]] = [:]

    init(tool: E16EngineTool) {
        self.tool = tool
        for field in tool.fields {
            if case .rows(_, let initial, _) = field.kind {
                rows[field.name] = (0 ..< initial).map { E16Row(id: $0) }
            }
        }
    }

    mutating func addRow(_ name: String) {
        var list = rows[name] ?? []
        guard list.count < Self.maxRows else { return }
        list.append(E16Row(id: (list.map(\.id).max() ?? -1) + 1))
        rows[name] = list
    }

    /// A list keeps at least one row.
    mutating func removeRow(_ name: String, id: Int) {
        guard let list = rows[name], list.count > 1 else { return }
        rows[name] = list.filter { $0.id != id }
    }

    /// The key of a row input, the same as the field pointer of the server.
    static func rowKey(_ name: String, _ index: Int, _ column: String, scalar: Bool) -> String {
        scalar ? "\(name).\(index)" : "\(name).\(index).\(column)"
    }

    /// Builds the request. The problems are by input key; with a problem there is no request.
    func request() -> (request: E16Request?, problems: [String: E16InputProblem]) {
        var body: [String: E16Value] = [:]
        var problems: [String: E16InputProblem] = [:]
        for field in tool.fields {
            switch field.kind {
            case .checkbox:
                E16Value.set(.flag(flags[field.name] ?? false), at: field.name, in: &body)
            case .rows(let columns, _, let scalar):
                let list = items(field.name, columns: columns, scalar: scalar, problems: &problems)
                E16Value.set(.list(list), at: field.name, in: &body)
            default:
                let typed = Typed(text: texts[field.name], choice: choices[field.name], key: field.name)
                if let value = read(field, typed, problems: &problems) {
                    E16Value.set(value, at: field.name, in: &body)
                }
            }
        }
        guard problems.isEmpty else { return (nil, problems) }
        return (E16Request(tool: tool, body: body), problems)
    }

    private func items(
        _ name: String,
        columns: [E16Field],
        scalar: Bool,
        problems: inout [String: E16InputProblem]
    ) -> [E16Value] {
        var list: [E16Value] = []
        for (index, row) in (rows[name] ?? []).enumerated() {
            var item: [String: E16Value] = [:]
            for column in columns {
                let typed = Typed(
                    text: row.texts[column.name],
                    choice: row.choices[column.name],
                    key: Self.rowKey(name, index, column.name, scalar: scalar)
                )
                guard let value = read(column, typed, problems: &problems) else { continue }
                if scalar {
                    list.append(value)
                } else {
                    E16Value.set(value, at: column.name, in: &item)
                }
            }
            if !scalar { list.append(.object(item)) }
        }
        return list
    }

    private struct Typed {
        let text: String?
        let choice: String?
        let key: String
    }

    /// The value to send for one input. Nil sends nothing.
    private func read(
        _ field: E16Field,
        _ typed: Typed,
        problems: inout [String: E16InputProblem]
    ) -> E16Value? {
        if case .select(let options) = field.kind {
            return (typed.choice ?? options.first).map { E16Value.text($0) }
        }
        let text = (typed.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty {
            if !field.isOptional { problems[typed.key] = .required }
            return nil
        }
        let isAmount = field.kind == .decimal || field.unit?.isAmount == true
        guard let number = isAmount ? DailyInput.amount(text) : DailyInput.number(text) else {
            problems[typed.key] = .notANumber
            return nil
        }
        guard field.kind == .decimal else { return .number(number) }
        return .text(text.replacingOccurrences(of: ",", with: "."))
    }
}
