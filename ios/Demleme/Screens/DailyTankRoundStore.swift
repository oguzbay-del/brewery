import Foundation
import Observation

enum DailyTankRoundPhase: Equatable, Sendable {
    case loading
    case empty
    case ready([TankRoundRow])
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class DailyTankRoundStore {
    private(set) var phase: DailyTankRoundPhase = .loading
    /// The PDF page of the shown round, for the share sheet.
    private(set) var printFile: ExportFile?

    @ObservationIgnored private let service: any DailyTankRoundService
    @ObservationIgnored private var generation = 0

    init(service: any DailyTankRoundService) {
        self.service = service
    }

    /// The tour date of `now` in the device time zone, as `YYYY-MM-DD`.
    static func tourDate(_ now: Date, timeZone: TimeZone = .current) -> String {
        now.formatted(Date.ISO8601FormatStyle(timeZone: timeZone).year().month().day())
    }

    func load(now: Date = .now) async {
        generation += 1
        let current = generation
        phase = .loading
        discardPrintFile()
        do {
            let rows = try await service.tour(date: Self.tourDate(now))
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = rows.isEmpty ? .empty : .ready(rows)
            if !rows.isEmpty {
                // Without the file the round is still on the screen; the share button is hidden.
                printFile = try? TankRoundPrint.file(rows, date: Self.tourDate(now))
            }
        } catch {
            guard current == generation, !(error is CancellationError) else { return }
            if error as? DailyTankRoundServiceError == .noWorkspace {
                phase = .failed(.noWorkspace)
            } else {
                phase = .failed(IPadScreenFailure.from(error))
            }
        }
    }

    /// Removes the temporary PDF.
    func discardPrintFile() {
        printFile?.remove()
        printFile = nil
    }
}
