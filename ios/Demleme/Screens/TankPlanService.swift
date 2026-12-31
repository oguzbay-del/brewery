import Foundation

/// The tank plan for a range of days (`tank_plan_get`). The server finds the conflicts and
/// calculates the figures.
struct TankPlan: Decodable, Equatable, Sendable {
    struct Vessel: Decodable, Equatable, Identifiable, Sendable {
        let vesselId: String
        let name: String
        let kind: String
        let capacityL: Double

        var id: String { vesselId }
    }

    /// One batch in one vessel, actual or planned.
    struct Entry: Decodable, Equatable, Identifiable, Sendable {
        let occupancyId: String
        let vesselId: String
        let batchName: String
        let stage: String
        let startDate: String
        /// The day on which the vessel is free again.
        let endDate: String
        /// False when the batch is in the vessel and no plan says when it leaves.
        let endKnown: Bool
        let planned: Bool
        let volumeL: Double?

        var id: String { occupancyId }
    }

    struct Conflict: Decodable, Equatable, Sendable {
        let occupancyIds: [String]
    }

    struct Summary: Decodable, Equatable, Sendable {
        let vesselCount: Int
        let occupiedCount: Int
        let occupiedVolumeL: Double
        let capacityL: Double
        let fillPercent: Int
        let freeSoon: [String]
    }

    let from: String
    let days: Int
    /// Today in the time zone of the workspace.
    let today: String
    let vessels: [Vessel]
    let entries: [Entry]
    let conflicts: [Conflict]
    let summary: Summary

    /// The entries of one vessel, by first day. A contract day sorts as text.
    func entries(of vessel: Vessel) -> [Entry] {
        entries.filter { $0.vesselId == vessel.vesselId }.sorted { $0.startDate < $1.startDate }
    }

    func isInConflict(_ entry: Entry) -> Bool {
        conflicts.contains { $0.occupancyIds.contains(entry.occupancyId) }
    }
}

/// A shift of the visible days. It is a calendar step, not a plan value.
enum TankPlanRange {
    static let weekChoices = [2, 4, 8]

    static func shifted(_ day: String, byDays days: Int) -> String? {
        guard let date = PurchasingFormat.date(from: day),
              let moved = Calendar(identifier: .gregorian).date(byAdding: .day, value: days, to: date)
        else { return nil }
        return PurchasingFormat.string(from: moved)
    }
}

/// The form values of a planned placement. The server checks them.
struct TankPlanDraft: Equatable, Sendable {
    var vesselID = ""
    var batchID = ""
    var startsOn: Date
    var endsOn: Date
    var volumeText = ""

    /// `today` is the day of the workspace. The end is two weeks later, as on the web.
    init(today: String) {
        let start = PurchasingFormat.date(from: today) ?? Date()
        startsOn = start
        endsOn = Calendar(identifier: .gregorian).date(byAdding: .day, value: 14, to: start) ?? start
    }

    var canSave: Bool {
        !vesselID.isEmpty && !batchID.isEmpty && (volumeText.nonEmpty == nil || volume != nil)
    }

    var volume: Double? { DailyInput.positiveNumber(volumeText) }
}

protocol TankPlanService: Sendable {
    /// True with `batch.plan`.
    func canPlan() async -> Bool
    /// `from: nil` uses the server default: seven days before today.
    func plan(from: String?, days: Int) async throws -> TankPlan
    func batches() async throws -> [BatchOption]
    func place(_ draft: TankPlanDraft) async throws
    func remove(_ entry: TankPlan.Entry) async throws
}

struct LiveTankPlanService: TankPlanService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var retryKeys = RetryKeys.shared

    func canPlan() async -> Bool {
        await RecordEditor.allows("batch.plan", in: workspace)
    }

    func plan(from: String?, days: Int) async throws -> TankPlan {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.tank_plan_get(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(from: from, days: Int32(clamping: days))
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(TankPlan.self, from: data)
    }

    func batches() async throws -> [BatchOption] {
        try await BatchOption.loader(api: api, workspace: workspace)().filter(\.isOpen)
    }

    /// `vessels_plan_place`
    func place(_ draft: TankPlanDraft) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let vesselID = draft.vesselID
        let body = Components.Schemas.NewPlannedPlacement(
            batch_id: draft.batchID,
            ends_on: PurchasingFormat.string(from: draft.endsOn),
            starts_on: PurchasingFormat.string(from: draft.startsOn),
            volume_l: draft.volume
        )
        let signature = try RetryKeys.Signature(
            operation: "vessels_plan_place", workspaceID: workspaceID, ids: ["id": vesselID], body: body
        )
        let api = api
        try await retryKeys.send(signature) { idempotencyKey in
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.vessels_plan_place(
                    .init(
                        path: .init(workspace_id: workspaceID, id: vesselID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(body)
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
    }

    /// `vessels_plan_remove`. The server refuses an actual occupancy.
    func remove(_ entry: TankPlan.Entry) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let output = try await api.client.vessels_plan_remove(
            .init(
                path: .init(workspace_id: workspaceID, id: entry.vesselId, occupancy_id: entry.occupancyId)
            )
        )
        guard case .noContent = output else { throw APIError.unexpected(status: 0) }
    }
}
