import Foundation

/// Status of a brew-day step, as the server sends it (`BatchStep.status`).
enum BrewDayStepStatus: String, Codable, Sendable {
    case pending
    case running
    case done
    case skipped
}

/// One step of the brew day (`BatchStep` of `batchstep_list`).
struct BrewDayStep: Identifiable, Equatable, Codable, Sendable {
    let id: String
    let position: Int
    let kind: String
    let name: String
    /// Raw status. An unknown value is kept so that the screen can show it as unknown.
    var status: String
    var version: Int
    var plannedStartAt: Date?
    var plannedEndAt: Date?
    var actualStartAt: Date?
    var actualEndAt: Date?

    var stepStatus: BrewDayStepStatus? { BrewDayStepStatus(rawValue: status) }

    /// True when the step is open: a user can still start or finish it.
    var isOpen: Bool { stepStatus == .pending || stepStatus == .running }
}

/// One timer of a package step (`content.steps[].timers[]`), calculated by the server.
struct BrewDayTimer: Equatable, Codable, Sendable {
    /// Label from the server, for example "Add Cascade (30 g)".
    let label: String
    /// Minutes from the start of the step.
    let atMinute: Double
    /// Length of the timer in seconds. Zero for an addition alarm.
    let durationSeconds: Double
}

/// One step of the brew-day package (`content.steps[]`).
struct BrewDayPackageStep: Equatable, Codable, Sendable {
    let position: Int
    let stepID: String?
    let kind: String
    let name: String
    let durationMinutes: Double?
    let timers: [BrewDayTimer]
}

/// The signed brew-day package of a batch (`BrewDayPackage`). The device runs it; it does not
/// calculate anything. Only this package and its steps work without a connection.
struct BrewDayPackage: Equatable, Codable, Sendable {
    let id: String
    let batchID: String
    let contentVersion: Int
    let expiresAt: Date?
    let revokedAt: Date?
    let batchName: String?
    let batchCode: String?
    let steps: [BrewDayPackageStep]

    /// True when the server still accepts measurements that name this package.
    func isUsable(at now: Date) -> Bool {
        guard revokedAt == nil else { return false }
        guard let expiresAt else { return true }
        return expiresAt > now
    }

    /// The package step of a batch step: by step id, else by position and kind.
    func packageStep(for step: BrewDayStep) -> BrewDayPackageStep? {
        steps.first { $0.stepID == step.id }
            ?? steps.first { $0.position == step.position && $0.kind == step.kind }
    }
}

/// Reading kinds of the brew-day screen. The raw value is the `NewMeasurement.kind` code.
/// Values are in SI units, as the server stores them.
enum BrewDayMeasurementKind: String, CaseIterable, Identifiable, Codable, Sendable {
    case temperature = "temp_c"
    case gravity = "sg"
    case volume = "volume_l"
    case ph

    var id: String { rawValue }

    /// Catalog unit code of the value.
    var unitCode: String {
        switch self {
        case .temperature: "c"
        case .gravity: "sg"
        case .volume: "l"
        case .ph: "ph"
        }
    }
}

/// One reading that the user entered. The id is a client UUID: the server stores the same id
/// with the same data once, so a repeated send is safe.
struct BrewDayMeasurement: Identifiable, Equatable, Codable, Sendable {
    let id: String
    let kind: BrewDayMeasurementKind
    let value: Double
    let measuredAt: Date
    var packageID: String?
}

/// A step status change that the user made.
struct BrewDayStepChange: Equatable, Codable, Sendable {
    let stepID: String
    let status: BrewDayStepStatus
    /// Time of the change on the device. It becomes the actual start or end of the step.
    let at: Date
    /// Why a completed batch is corrected.
    var reason: String? = nil
}

/// A write that waits for the connection. Only brew-day writes wait (plan › Veri).
enum BrewDayPendingWrite: Equatable, Codable, Sendable {
    case measurement(BrewDayMeasurement)
    case step(BrewDayStepChange)
}

/// The last steps and package that the device read for a batch. The device keeps this copy so
/// that the brew day opens without a connection. It is read only.
struct BrewDaySnapshot: Equatable, Codable, Sendable {
    var steps: [BrewDayStep]
    var dayPackage: BrewDayPackage?
    var savedAt: Date
}
