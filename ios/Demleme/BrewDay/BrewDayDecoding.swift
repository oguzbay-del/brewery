import Foundation

/// Reads the brew-day JSON of the server. The generated client types the list and package
/// bodies as free objects, so this file reads the raw JSON.
enum BrewDayDecoding {
    enum DecodingError: Error, Equatable {
        case unreadable
    }

    /// Parses an RFC 3339 time. The server can send up to six fraction digits, which
    /// `ISO8601DateFormatter` does not read, so the fraction is added here.
    static func date(_ value: Any?) -> Date? {
        guard let text = value as? String, let timeIndex = text.firstIndex(of: "T") else { return nil }
        var base = text
        var fraction = 0.0
        if let dot = text[timeIndex...].firstIndex(of: ".") {
            let rest = text[text.index(after: dot)...]
            let digits = rest.prefix { $0.isNumber }
            fraction = Double("0.\(digits)") ?? 0
            base = String(text[..<dot]) + String(rest.dropFirst(digits.count))
        }
        let formatter = ISO8601DateFormatter()
        return formatter.date(from: base).map { $0.addingTimeInterval(fraction) }
    }

    static func object(_ data: Data) throws -> [String: Any] {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw DecodingError.unreadable
        }
        return object
    }

    /// The `items` of a `batchstep_list` page, in position order.
    static func steps(_ data: Data) throws -> [BrewDayStep] {
        guard let items = try object(data)["items"] as? [[String: Any]] else {
            throw DecodingError.unreadable
        }
        return items.compactMap { step($0) }.sorted { $0.position < $1.position }
    }

    static func step(_ object: [String: Any]) -> BrewDayStep? {
        guard let id = object["id"] as? String,
              let position = int(object["position"]),
              let kind = object["kind"] as? String,
              let name = object["name"] as? String,
              let status = object["status"] as? String
        else { return nil }
        return BrewDayStep(
            id: id,
            position: position,
            kind: kind,
            name: name,
            status: status,
            version: int(object["version"]) ?? 0,
            plannedStartAt: date(object["planned_start_at"]),
            plannedEndAt: date(object["planned_end_at"]),
            actualStartAt: date(object["actual_start_at"]),
            actualEndAt: date(object["actual_end_at"])
        )
    }

    static func step(data: Data) throws -> BrewDayStep {
        guard let parsed = try step(object(data)) else { throw DecodingError.unreadable }
        return parsed
    }

    /// A `BrewDayPackage` with its `content` (`schema_version` 1).
    static func dayPackage(_ data: Data) throws -> BrewDayPackage {
        let object = try object(data)
        guard let id = object["id"] as? String,
              let batchID = object["batch_id"] as? String
        else { throw DecodingError.unreadable }
        let content = object["content"] as? [String: Any] ?? [:]
        let batch = content["batch"] as? [String: Any] ?? [:]
        let steps = (content["steps"] as? [[String: Any]] ?? []).compactMap { packageStep($0) }
        return BrewDayPackage(
            id: id,
            batchID: batchID,
            contentVersion: int(object["content_version"]) ?? 0,
            expiresAt: date(object["expires_at"]),
            revokedAt: date(object["revoked_at"]),
            batchName: batch["name"] as? String,
            batchCode: batch["code"] as? String,
            steps: steps.sorted { $0.position < $1.position }
        )
    }

    static func packageStep(_ object: [String: Any]) -> BrewDayPackageStep? {
        guard let position = int(object["position"]),
              let kind = object["kind"] as? String
        else { return nil }
        let timers = (object["timers"] as? [[String: Any]] ?? []).compactMap { timer -> BrewDayTimer? in
            guard let atMinute = double(timer["at_min"]) else { return nil }
            return BrewDayTimer(
                label: timer["label"] as? String ?? "",
                atMinute: atMinute,
                durationSeconds: double(timer["duration_s"]) ?? 0
            )
        }
        return BrewDayPackageStep(
            position: position,
            stepID: object["step_id"] as? String,
            kind: kind,
            name: object["name"] as? String ?? kind,
            durationMinutes: double(object["duration_min"]),
            timers: timers.sorted { $0.atMinute < $1.atMinute }
        )
    }

    private static func int(_ value: Any?) -> Int? {
        (value as? NSNumber)?.intValue
    }

    private static func double(_ value: Any?) -> Double? {
        guard let number = value as? NSNumber, number.doubleValue.isFinite else { return nil }
        return number.doubleValue
    }
}
