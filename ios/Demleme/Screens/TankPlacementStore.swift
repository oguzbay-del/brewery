import Foundation
import Observation

enum TankPlacementPhase: Equatable, Sendable {
    /// No permission, no module, or the batch is already in a tank.
    case hidden
    case loading
    case failed
    /// The empty tanks. The list can be empty.
    case ready([TankPlacementTank])
    /// The name of the tank that now holds the batch.
    case placed(String)
}

@MainActor
@Observable
final class TankPlacementStore {
    let batchID: String
    private(set) var phase = TankPlacementPhase.hidden
    private(set) var isSaving = false
    private(set) var notice: TankWriteFailure?

    @ObservationIgnored private let service: any TankPlacementService
    @ObservationIgnored private var generation = 0

    init(service: any TankPlacementService, batchID: String) {
        self.service = service
        self.batchID = batchID
    }

    func load() async {
        if case .placed = phase { return }
        generation += 1
        let current = generation
        notice = nil
        guard await service.canPlace(), current == generation else { return }
        phase = .loading
        await readTanks(generation: current)
    }

    func place(vesselID: String, volumeL: Double, occurredAt: Date) async {
        guard case .ready(let tanks) = phase, !isSaving, volumeL > 0,
              let tank = tanks.first(where: { $0.id == vesselID })
        else { return }
        isSaving = true
        defer { isSaving = false }
        notice = nil
        generation += 1
        let current = generation
        do {
            try await service.place(
                TankPlacementRequest(
                    vesselID: vesselID, batchID: batchID, volumeL: volumeL, occurredAt: occurredAt
                )
            )
            phase = .placed(tank.vesselName)
        } catch let failure as TankWriteFailure {
            notice = failure
            // The server refused the placement: the tank list can be old.
            if failure.status == 409 { await readTanks(generation: current) }
        } catch is CancellationError {
            return
        } catch {
            notice = TankWriteFailure.from(error, body: nil)
        }
    }

    /// A failed read after a refusal keeps the list that the form shows.
    private func readTanks(generation current: Int) async {
        do {
            let tanks = try await service.tanks()
            guard current == generation else { return }
            let isPlaced = tanks.contains { $0.batchID?.caseInsensitiveCompare(batchID) == .orderedSame }
            phase = isPlaced ? .hidden : .ready(tanks.filter { $0.batchID == nil })
        } catch {
            guard current == generation, phase == .loading else { return }
            phase = APIError.unwrap(error)?.status == 403 ? .hidden : .failed
        }
    }
}
