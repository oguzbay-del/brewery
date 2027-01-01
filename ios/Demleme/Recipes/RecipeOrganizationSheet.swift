import SwiftUI

/// E11 on the iPad: the recipe folders and tags of the workspace. It needs `recipe.edit`.
struct RecipeOrganizationSheet: View {
    let service: any RecipeOrganizationService

    @Environment(\.dismiss) private var dismiss
    @State private var loader = RecordLoader<RecipeOrganization>()
    @State private var writer = RecordWriter()
    @State private var newNames: [RecipeOrganizationKind: String] = [:]
    @State private var renaming: Target?
    @State private var renamedName = ""
    @State private var deleting: Target?

    /// The limit of a tag name. A folder name can be longer on the server.
    nonisolated private static let nameLimit = 100

    private struct Target: Equatable {
        let kind: RecipeOrganizationKind
        let item: RecipeOrganizationItem
    }

    var body: some View {
        NavigationStack {
            DailyLoadView(load: loader.load, retry: { Task { await load() } }, content: { list($0) })
                .navigationTitle(RecordText.text("recipe_organization.title"))
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(UiText.text("equipment.close")) { dismiss() }
                            .accessibilityIdentifier("e11.organization.close")
                    }
                }
        }
        .task { await load() }
        .newRetryDraft("folder_create", "tag_create")
        .alert(
            UiText.text("recipe_actions.rename"),
            isPresented: isShown($renaming),
            presenting: renaming
        ) { target in
            TextField(RecordText.text("recipe_organization.name"), text: $renamedName)
            Button(RecordText.text("record.cancel"), role: .cancel) {}
            Button(RecordText.text("record.save")) { rename(target) }
        }
        .alert(
            RecordText.text("record.delete_title", ["name": deleting?.item.name ?? ""]),
            isPresented: isShown($deleting),
            presenting: deleting
        ) { target in
            Button(RecordText.text("record.delete"), role: .destructive) {
                run { service in try await service.delete(target.kind, item: target.item) }
            }
            Button(RecordText.text("record.cancel"), role: .cancel) {}
        }
        .accessibilityIdentifier("e11.organization")
    }

    private func isShown(_ target: Binding<Target?>) -> Binding<Bool> {
        Binding(
            get: { target.wrappedValue != nil },
            set: { if !$0 { target.wrappedValue = nil } }
        )
    }

    private func list(_ organization: RecipeOrganization) -> some View {
        List {
            if let failure = writer.failure {
                Callout(tone: .error, title: RecipeActionFailureText.message(failure))
                    .accessibilityIdentifier("e11.organization.error")
            }
            ForEach(RecipeOrganizationKind.allCases) { kind in
                Section(RecordText.text("recipe_organization.\(kind.rawValue)_title")) {
                    if organization.items(kind).isEmpty {
                        Text(RecordText.text("recipe_organization.none"))
                            .foregroundStyle(DemlemeColor.label2)
                    }
                    ForEach(organization.items(kind)) { item in
                        row(Target(kind: kind, item: item))
                    }
                    addRow(kind)
                }
            }
        }
        .listStyle(.insetGrouped)
        .disabled(writer.isSaving)
    }

    private func row(_ target: Target) -> some View {
        HStack(spacing: DemlemeMetric.space3) {
            Text(target.item.name)
            Spacer(minLength: 0)
            Button {
                renamedName = target.item.name
                renaming = target
            } label: {
                Label(UiText.text("recipe_actions.rename"), systemImage: "pencil")
            }
            .accessibilityIdentifier("e11.organization.rename.\(target.item.id)")
            Button(role: .destructive) {
                deleting = target
            } label: {
                Label(RecordText.text("record.delete"), systemImage: "trash")
            }
            .accessibilityIdentifier("e11.organization.delete.\(target.item.id)")
        }
        .labelStyle(.iconOnly)
        .buttonStyle(.borderless)
        .frame(minHeight: DemlemeMetric.tapMin)
    }

    private func addRow(_ kind: RecipeOrganizationKind) -> some View {
        let text = Binding<String>(
            get: { newNames[kind] ?? "" },
            set: { newNames[kind] = $0 }
        )
        return HStack {
            TextField(RecordText.text("recipe_organization.\(kind.rawValue)_new"), text: text)
                .accessibilityIdentifier("e11.organization.new.\(kind.rawValue)")
            Button(RecordText.text("recipe_organization.add")) { create(kind) }
                .buttonStyle(.borderless)
                .disabled(Self.name(newNames[kind] ?? "") == nil)
                .accessibilityIdentifier("e11.organization.add.\(kind.rawValue)")
        }
    }

    /// `nil` for a name that the server refuses.
    nonisolated static func name(_ text: String) -> String? {
        guard let name = text.nonEmpty, name.unicodeScalars.count <= nameLimit else { return nil }
        return name
    }

    private func create(_ kind: RecipeOrganizationKind) {
        guard let name = Self.name(newNames[kind] ?? "") else { return }
        run(
            { service in try await service.create(kind, name: name) },
            onSaved: { newNames[kind] = "" }
        )
    }

    private func rename(_ target: Target) {
        guard let name = Self.name(renamedName), name != target.item.name else { return }
        run { service in try await service.rename(target.kind, item: target.item, name: name) }
    }

    private func load() async {
        let service = service
        await loader.run { try await service.organization() }
    }

    /// Sends one action and reads the lists again: the next action needs the new versions.
    private func run(
        _ action: @escaping @Sendable (any RecipeOrganizationService) async throws -> Void,
        onSaved: @escaping @MainActor () -> Void = {}
    ) {
        let service = service
        Task {
            let isSaved = await writer.run { try await action(service) }
            if isSaved { onSaved() }
            if isSaved || writer.failure?.status == 412 { await load() }
        }
    }
}
