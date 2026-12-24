import Foundation

/// E58 with the generated client: `workspace_mode_get` and `workspace_mode_set`.
struct LiveModeSeparationService: ModeSeparationService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func load() async throws -> WorkspaceModeSnapshot {
        guard let context = try await workspace.context(useCache: false) else {
            throw ModeSeparationServiceError.noWorkspace
        }
        // Without the permission the mode operation answers 403. The session has the mode.
        guard context.permissions.contains("workspace.manage") else {
            return WorkspaceModeSnapshot(
                mode: Self.mode(context.mode),
                otherMembers: 0,
                sharedDevices: 0,
                version: 0,
                canChange: false
            )
        }
        let output = try await api.client.workspace_mode_get(.init(path: .init(workspace_id: context.id)))
        guard case let .ok(ok) = output else { throw ModeSeparationServiceError.unreadableResponse }
        return try Self.snapshot(ok.body.json)
    }

    func change(to mode: WorkspaceMode, version: Int64) async throws -> WorkspaceModeSnapshot {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ModeSeparationServiceError.noWorkspace
        }
        let etag = "\"\(version)\""
        let api = api
        let output = try await APIClient.withHeaders(ifMatch: etag) {
            try await api.client.workspace_mode_set(
                .init(
                    path: .init(workspace_id: workspaceID),
                    headers: .init(If_hyphen_Match: etag),
                    body: .json(.init(mode: mode.rawValue))
                )
            )
        }
        guard case let .ok(ok) = output else { throw ModeSeparationServiceError.unreadableResponse }
        let changed = try Self.snapshot(ok.body.json)
        // The other screens read the mode and the permissions from the resolver. The change is
        // saved, so a failed read must not make it look like a failure.
        await workspace.reset()
        return changed
    }

    func startStepUp() async throws -> PasskeyCeremony {
        try await LiveAccountAccessService(api: api).startStepUp()
    }

    func finishStepUp(challengeID: String, answer: PasskeyAssertionAnswer) async throws {
        try await LiveAccountAccessService(api: api).finishStepUp(challengeID: challengeID, answer: answer)
    }

    private static func snapshot(_ body: Components.Schemas.WorkspaceModeResponse) -> WorkspaceModeSnapshot {
        WorkspaceModeSnapshot(
            mode: mode(body.mode),
            otherMembers: Int(body.other_members),
            sharedDevices: Int(body.shared_devices),
            version: Int64(body.version),
            canChange: true
        )
    }

    private static func mode(_ value: String) -> WorkspaceMode {
        WorkspaceMode(rawValue: value) ?? .home
    }
}
