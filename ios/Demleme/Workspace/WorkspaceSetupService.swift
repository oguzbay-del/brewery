import Foundation

/// Creates the first workspace of a signed-in user (E10 `pane-ob`, T3.7).
protocol WorkspaceSetupService: Sendable {
    func create(_ input: WorkspaceCreateInput) async throws -> WorkspaceContext
}

/// Calls `POST /v1/workspaces` through the shared resolver, so every screen then sees the new workspace.
struct LiveWorkspaceSetupService: WorkspaceSetupService {
    let workspace: WorkspaceResolver

    func create(_ input: WorkspaceCreateInput) async throws -> WorkspaceContext {
        try await workspace.create(input)
    }
}
