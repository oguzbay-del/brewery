import Foundation
import Observation

/// The text of one measured brew in the form.
struct CalibrationObservationDraft: Identifiable, Equatable, Sendable {
    let id = UUID()
    var volume = ""
    var extract = ""
    var malt = ""
    var measuredHot = false

    var isBlank: Bool {
        [volume, extract, malt].allSatisfy { $0.trimmingCharacters(in: .whitespaces).isEmpty }
    }

    /// `nil` when a value is missing or is not a number above zero.
    var input: CalibrationObservationInput? {
        guard let volume = Self.positive(volume),
              let extract = Self.positive(extract),
              let malt = Self.positive(malt)
        else { return nil }
        return CalibrationObservationInput(
            wortVolumeL: volume, wortExtractP: extract, maltKg: malt, measuredHot: measuredHot
        )
    }

    private static func positive(_ text: String) -> Double? {
        // A Turkish keyboard writes a decimal comma.
        let normalized = text.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        guard let value = Double(normalized), value.isFinite, value > 0 else { return nil }
        return value
    }
}

/// The equipment choice and the measured brews of E54.
@MainActor
@Observable
final class CalibrationEntryStore {
    enum Phase: Equatable, Sendable {
        case loading
        case empty
        case failed
        case ready([CalibrationEquipment])
    }

    /// The most brews that `equipment_calibrate` accepts.
    static let maxRows = 20

    private(set) var phase: Phase = .loading
    var selectedID = ""
    var rows = [CalibrationObservationDraft(), CalibrationObservationDraft()]

    @ObservationIgnored private let load: @Sendable () async throws -> [CalibrationEquipment]

    init(load: @escaping @Sendable () async throws -> [CalibrationEquipment]) {
        self.load = load
    }

    /// The brews for the server, or `nil` when the form is not complete. Blank rows do not count.
    var observations: [CalibrationObservationInput]? {
        let filled = rows.filter { !$0.isBlank }
        let inputs = filled.compactMap(\.input)
        guard !inputs.isEmpty, inputs.count == filled.count else { return nil }
        return inputs
    }

    func addRow() {
        guard rows.count < Self.maxRows else { return }
        rows.append(CalibrationObservationDraft())
    }

    func reload() async {
        do {
            let equipment = try await load()
            if !equipment.contains(where: { $0.id == selectedID }) {
                selectedID = equipment.first?.id ?? ""
            }
            phase = equipment.isEmpty ? .empty : .ready(equipment)
        } catch {
            if !(error is CancellationError) { phase = .failed }
        }
    }
}
