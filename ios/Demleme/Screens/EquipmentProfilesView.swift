import SwiftUI

/// One equipment profile, with the fields that the iPad changes.
struct EquipmentProfile: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let version: Int
    let name: String?
    let isDefault: Bool?
    let batchVolumeL: Double?
    let efficiencyPct: Double?
    let boilTimeMin: Double?
    let boilOffLPerH: Double?
    let trubLossL: Double?
    let fermenterLossL: Double?
    let mashTunVolumeL: Double?
    let notes: String?

    var displayName: String { name?.nonEmpty ?? id }

    /// The same fields as the web form (`equipment_update`).
    var editTarget: RecordEditTarget {
        RecordEditTarget(
            id: id,
            version: version,
            name: displayName,
            fields: volumeFields + lossFields,
            deleteMessage: RecordText.text("record.body_restore")
        )
    }

    private var volumeFields: [RecordField] {
        [
            .text("name", Self.label("name"), name, limit: 200),
            .number("batch_volume_l", Self.label("batch_volume"), batchVolumeL, isPositive: true),
            .number("efficiency_pct", Self.label("efficiency"), efficiencyPct),
            .number("boil_time_min", Self.label("boil_time"), boilTimeMin),
            .number("boil_off_l_per_h", Self.label("boil_off"), boilOffLPerH),
        ]
    }

    private var lossFields: [RecordField] {
        [
            .number("trub_loss_l", Self.label("trub_loss"), trubLossL),
            .number("fermenter_loss_l", Self.label("fermenter_loss"), fermenterLossL),
            .number(
                "mash_tun_volume_l", Self.label("mash_tun_volume"), mashTunVolumeL,
                isPositive: true, empty: .null
            ),
            .flag("is_default", Self.label("is_default"), isDefault ?? false),
            .text("notes", Self.label("notes"), notes, limit: 4000, empty: .null),
        ]
    }

    private static func label(_ key: String) -> String {
        RecordText.text("equipment_edit.\(key)")
    }
}

protocol EquipmentProfilesService: Sendable {
    func profiles() async throws -> [EquipmentProfile]
}

/// `equipment_list`, all pages.
struct LiveEquipmentProfilesService: EquipmentProfilesService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func profiles() async throws -> [EquipmentProfile] {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        return try await RecordPages.all(EquipmentProfile.self) { cursor in
            let output = try await api.client.equipment_list(
                .init(path: .init(workspace_id: workspaceID), query: .init(limit: 100, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }
}

/// E29 on the iPad: the equipment profiles of the workspace. The user adds a profile with the
/// wizard, and changes or deletes one. The view needs a `NavigationStack` around it.
struct EquipmentProfilesView: View {
    let service: any EquipmentProfilesService
    let editor: RecordEditor
    let wizard: any IPadE29EquipmentWizardService

    @State private var loader = RecordLoader<[EquipmentProfile]>()
    @State private var canEdit = false
    @State private var editing: RecordEditTarget?
    @State private var showsWizard = false

    var body: some View {
        DailyLoadView(load: loader.load, retry: { Task { await load() } }, content: { list($0) })
            .navigationTitle(UiText.text("equipment.title"))
            .background(DemlemeColor.bg)
            .task { await load() }
            .task { canEdit = await editor.canEdit() }
            .toolbar {
                if canEdit {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            showsWizard = true
                        } label: {
                            Label(UiText.text("equipment.wizard_title"), systemImage: "plus")
                        }
                        .accessibilityIdentifier("e29.list.add")
                    }
                }
            }
            .navigationDestination(isPresented: $showsWizard) {
                IPadE29EquipmentWizardView(service: wizard)
            }
            .onChange(of: showsWizard) { _, isOpen in
                if !isOpen { Task { await load() } }
            }
            .sheet(item: $editing) { target in
                RecordEditSheet(
                    target: target,
                    editor: editor,
                    onChanged: { Task { await load() } },
                    onDeleted: { Task { await load() } }
                )
            }
            .accessibilityIdentifier("screen.e29.list")
    }

    @ViewBuilder
    private func list(_ profiles: [EquipmentProfile]) -> some View {
        if profiles.isEmpty {
            StateView(kind: .empty, title: UiText.text("equipment.empty"))
        } else {
            List(profiles) { profile in
                Button {
                    editing = profile.editTarget
                } label: {
                    row(profile)
                }
                .disabled(!canEdit)
                .accessibilityIdentifier("e29.list.\(profile.id)")
            }
            .listStyle(.insetGrouped)
        }
    }

    private func row(_ profile: EquipmentProfile) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(profile.displayName)
                    .foregroundStyle(DemlemeColor.label)
                if profile.isDefault == true {
                    Text(UiText.text("equipment.default_label"))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
            Spacer(minLength: DemlemeMetric.space3)
            Text(Self.values(profile))
                .font(.subheadline.monospacedDigit())
                .foregroundStyle(DemlemeColor.label2)
                .multilineTextAlignment(.trailing)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    /// The batch volume and the efficiency, as the server sends them.
    static func values(_ profile: EquipmentProfile, locale: KatalogLocale = .device) -> String {
        let volume = profile.batchVolumeL.map { "\(UiText.number($0, locale: locale)) L" }
        let efficiency = profile.efficiencyPct.map { "\(UiText.number($0, locale: locale)) %" }
        return [volume, efficiency].compactMap { $0 }.joined(separator: " · ")
    }

    private func load() async {
        let service = service
        await loader.run { try await service.profiles() }
    }
}
