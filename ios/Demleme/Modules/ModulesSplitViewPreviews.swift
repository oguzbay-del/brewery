import SwiftUI

#if DEBUG

private func previewModules() -> [ModuleSnapshot] {
    [
        ModuleSnapshot(id: "core", enabled: true, readOnly: false),
        ModuleSnapshot(id: "production", enabled: true, readOnly: true),
        ModuleSnapshot(id: "quality", enabled: false, readOnly: false)
    ]
}

private struct PreviewModulesService: ModulesService {
    enum Output: Sendable {
        case modules([ModuleSnapshot])
        case noWorkspace
        case failure(APIError)
    }

    let output: Output

    func loadModules() async throws -> [ModuleSnapshot]? {
        switch output {
        case let .modules(modules):
            return modules
        case .noWorkspace:
            return nil
        case let .failure(error):
            throw error
        }
    }
}

#Preview("Split - ready") {
    @Previewable @State var selection: String? = nil
    let store = ModulesStore(service: PreviewModulesService(output: .modules(previewModules())))
    ModulesSplitView(store: store, selection: $selection)
        .task { await store.load() }
}

#Preview("Split - core selected") {
    @Previewable @State var selection: String? = "core"
    let store = ModulesStore(service: PreviewModulesService(output: .modules(previewModules())))
    ModulesSplitView(store: store, selection: $selection)
        .task { await store.load() }
}

#Preview("List - ready") {
    @Previewable @State var selection: String? = nil
    let store = ModulesStore(service: PreviewModulesService(output: .modules(previewModules())))
    NavigationStack {
        ModulesListView(store: store, selection: $selection)
    }
    .task { await store.load() }
}

#Preview("Split - no workspace") {
    @Previewable @State var selection: String? = nil
    let store = ModulesStore(service: PreviewModulesService(output: .noWorkspace))
    ModulesSplitView(store: store, selection: $selection)
        .task { await store.load() }
}

#Preview("Split - sign in required") {
    @Previewable @State var selection: String? = nil
    let store = ModulesStore(service: PreviewModulesService(output: .failure(.unexpected(status: 401))))
    ModulesSplitView(store: store, selection: $selection)
        .task { await store.load() }
}

#Preview("Split - not member") {
    @Previewable @State var selection: String? = nil
    let store = ModulesStore(service: PreviewModulesService(output: .failure(.unexpected(status: 404))))
    ModulesSplitView(store: store, selection: $selection)
        .task { await store.load() }
}

#Preview("Split - failed with request id") {
    @Previewable @State var selection: String? = nil
    let store = ModulesStore(
        service: PreviewModulesService(
            output: .failure(
                .problem(
                    code: "internal",
                    status: 500,
                    requestId: "req-632",
                    title: nil
                )
            )
        )
    )
    ModulesSplitView(store: store, selection: $selection)
        .task { await store.load() }
}

#Preview("List - ready dark") {
    @Previewable @State var selection: String? = "production"
    let store = ModulesStore(service: PreviewModulesService(output: .modules(previewModules())))
    NavigationStack {
        ModulesListView(store: store, selection: $selection)
    }
    .task { await store.load() }
    .preferredColorScheme(.dark)
}

#endif
