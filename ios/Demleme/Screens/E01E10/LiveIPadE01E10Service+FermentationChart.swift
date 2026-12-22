import Foundation

/// E06 chart data (T3.19): the batch measurements and the fermentation profile of the batch
/// recipe version. A failure of the profile reads does not fail the screen: the chart then
/// shows no target.
extension LiveIPadE01E10Service {
    func fermentationChart(
        workspaceID: String,
        batchID: String,
        measurements: Data
    ) async -> FermentationChartData? {
        let points = FermentationChartMapper.points(fromMeasurementPage: measurements)
        guard !points.isEmpty else { return nil }
        do {
            let targets = try await fermentationTargets(workspaceID: workspaceID, batchID: batchID)
            return FermentationChartData(
                points: points,
                targets: targets,
                targetState: targets.isEmpty ? .missing : .ready
            )
        } catch {
            return FermentationChartData(points: points, targets: [], targetState: .unavailable)
        }
    }

    private func fermentationTargets(
        workspaceID: String,
        batchID: String
    ) async throws -> [FermentationTargetSegment] {
        let batch = try await rawBody {
            let output = try await api.client.batch_get(
                .init(path: .init(workspace_id: workspaceID, id: batchID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let reference = FermentationChartMapper.batchReference(batch)
        guard let versionID = reference.versionID else { return [] }
        async let steps = rawBody {
            let output = try await api.client.batchstep_list(
                .init(path: .init(workspace_id: workspaceID, id: batchID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        async let version = rawBody {
            let output = try await api.client.recipe_version_get(
                .init(path: .init(workspace_id: workspaceID, id: versionID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let start = FermentationChartMapper.profileStart(
            stepsPage: try await steps,
            batchStartedAt: reference.startedAt
        )
        return FermentationChartMapper.segments(
            FermentationChartMapper.targetSteps(fromVersion: try await version),
            start: start
        )
    }

    private func rawBody(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE01E10ServiceError.unreadableResponse
        }
        return data
    }
}
