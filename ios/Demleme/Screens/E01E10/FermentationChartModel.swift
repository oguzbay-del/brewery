import Foundation

/// One reading on the fermentation chart (T3.19). The value is the server value (SI units).
struct FermentationChartPoint: Equatable, Identifiable, Sendable {
    enum Series: String, Sendable {
        case gravity
        case temperature
    }

    let id: String
    let series: Series
    let date: Date
    let value: Double
}

/// One step of the fermentation profile, placed on the time axis.
struct FermentationTargetSegment: Equatable, Identifiable, Sendable {
    let name: String
    let start: Date
    let end: Date
    let temperatureC: Double

    var id: String { "\(name)-\(start.timeIntervalSince1970)" }
}

/// One step of the `fermentation_snapshot` of a recipe version.
struct FermentationTargetStep: Equatable, Sendable {
    let name: String
    let days: Double
    let temperatureC: Double
}

enum FermentationTargetState: Equatable, Sendable {
    case ready
    case missing
    case unavailable
}

enum FermentationChartRange: String, CaseIterable, Identifiable, Sendable {
    case day
    case week
    case month
    case all

    var id: String { rawValue }

    var interval: TimeInterval? {
        switch self {
        case .day: 24 * 60 * 60
        case .week: 7 * 24 * 60 * 60
        case .month: 30 * 24 * 60 * 60
        case .all: nil
        }
    }
}

/// Chart data for the E06 batch detail. It holds server values only; it does no calculation.
struct FermentationChartData: Equatable, Sendable {
    let points: [FermentationChartPoint]
    let targets: [FermentationTargetSegment]
    let targetState: FermentationTargetState

    var isEmpty: Bool { points.isEmpty }

    /// The readings in the range. The window ends at the latest reading.
    func visiblePoints(in range: FermentationChartRange) -> [FermentationChartPoint] {
        guard let window = window(for: range) else { return [] }
        return points.filter { window.contains($0.date) }
    }

    /// The target segments that overlap the range, cut to the window.
    func visibleTargets(in range: FermentationChartRange) -> [FermentationTargetSegment] {
        guard let window = window(for: range) else { return [] }
        return targets.compactMap { segment in
            guard segment.end > window.lowerBound, segment.start < window.upperBound else {
                return nil
            }
            return FermentationTargetSegment(
                name: segment.name,
                start: max(segment.start, window.lowerBound),
                end: min(segment.end, window.upperBound),
                temperatureC: segment.temperatureC
            )
        }
    }

    func window(for range: FermentationChartRange) -> ClosedRange<Date>? {
        guard let first = points.first?.date, let last = points.last?.date else { return nil }
        guard let interval = range.interval else { return first ... last }
        return max(first, last.addingTimeInterval(-interval)) ... last
    }

    func latest(_ series: FermentationChartPoint.Series) -> FermentationChartPoint? {
        points.last { $0.series == series }
    }
}

/// Maps raw API answers (JSON) to chart data.
enum FermentationChartMapper {
    private static let day: TimeInterval = 24 * 60 * 60

    static func date(_ text: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fractional.date(from: text) { return date }
        return ISO8601DateFormatter().date(from: text)
    }

    /// Gravity (`sg`) and temperature (`temp_c`) readings of a `measurement_list` page, in time order.
    static func points(fromMeasurementPage data: Data) -> [FermentationChartPoint] {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let items = object["items"] as? [[String: Any]]
        else { return [] }
        let points: [FermentationChartPoint] = items.compactMap { item in
            guard let id = item["id"] as? String,
                  let kind = item["kind"] as? String,
                  let value = (item["value"] as? NSNumber)?.doubleValue,
                  value.isFinite,
                  let measuredAt = item["measured_at"] as? String,
                  let date = date(measuredAt)
            else { return nil }
            let series: FermentationChartPoint.Series
            switch kind {
            case "sg": series = .gravity
            case "temp_c": series = .temperature
            default: return nil
            }
            return FermentationChartPoint(id: id, series: series, date: date, value: value)
        }
        return points.sorted { left, right in
            left.date == right.date ? left.id < right.id : left.date < right.date
        }
    }

    /// Steps of `fermentation_snapshot` (`{steps: [{name, days, temp_c}]}`) in a `recipe_version_get` answer.
    /// A step without `days` may carry `duration_min`. Steps without a temperature or a duration are dropped.
    static func targetSteps(fromVersion data: Data) -> [FermentationTargetStep] {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let snapshot = object["fermentation_snapshot"] as? [String: Any],
              let steps = snapshot["steps"] as? [[String: Any]]
        else { return [] }
        return steps.compactMap { step in
            guard let temperature = (step["temp_c"] as? NSNumber)?.doubleValue,
                  temperature.isFinite
            else { return nil }
            let days = (step["days"] as? NSNumber)?.doubleValue
                ?? (step["duration_min"] as? NSNumber).map { $0.doubleValue / (24 * 60) }
            guard let days, days.isFinite, days > 0 else { return nil }
            return FermentationTargetStep(
                name: step["name"] as? String ?? "",
                days: days,
                temperatureC: temperature
            )
        }
    }

    /// The `recipe_version_id` and `started_at` of a `batch_get` answer.
    static func batchReference(_ data: Data) -> (versionID: String?, startedAt: Date?) {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return (nil, nil)
        }
        return (
            object["recipe_version_id"] as? String,
            (object["started_at"] as? String).flatMap(date)
        )
    }

    /// The start of the profile: the `ferment` step start (actual, else planned), else the brew start.
    static func profileStart(stepsPage data: Data, batchStartedAt: Date?) -> Date? {
        let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        let steps = object?["items"] as? [[String: Any]] ?? []
        let ferment = steps.first { $0["kind"] as? String == "ferment" }
        let actual = (ferment?["actual_start_at"] as? String).flatMap(date)
        let planned = (ferment?["planned_start_at"] as? String).flatMap(date)
        return actual ?? planned ?? batchStartedAt
    }

    /// Places the profile steps one after the other from the start.
    static func segments(_ steps: [FermentationTargetStep], start: Date?) -> [FermentationTargetSegment] {
        guard var cursor = start else { return [] }
        var result: [FermentationTargetSegment] = []
        for step in steps {
            let end = cursor.addingTimeInterval(step.days * day)
            result.append(
                FermentationTargetSegment(
                    name: step.name,
                    start: cursor,
                    end: end,
                    temperatureC: step.temperatureC
                )
            )
            cursor = end
        }
        return result
    }
}
