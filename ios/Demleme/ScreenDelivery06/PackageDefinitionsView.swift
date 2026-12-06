import SwiftUI

enum PackageKind: String, CaseIterable, Identifiable, Sendable {
    case bottle
    case can
    case keg
    case cask

    var id: String { rawValue }

    var name: DeliveryText {
        DeliveryText(key: "packages.kind.\(rawValue)", fallback: rawValue.capitalized)
    }
}

/// Fill state of one container. The server value is copied; nothing is calculated here.
enum PackageFillState: String, Sendable, Equatable {
    case empty
    case filled
    case partial

    var text: DeliveryText {
        DeliveryText(key: "packages.fill.\(rawValue)", fallback: rawValue.capitalized)
    }
}

/// One container record returned by `container_create` / `container_fill`.
struct ContainerRecord: Identifiable, Sendable, Equatable {
    let id: String
    let label: String
    let packageTypeID: String
    let packageTypeName: String
    let volume: String
    let fillState: PackageFillState
}

struct PackageDefinition: Identifiable, Sendable, Equatable {
    let id: String
    let kind: PackageKind
    let name: String
    let volume: String
    let material: String
    let returnable: Bool
    let usageSummary: String?
}

struct PackageDefinitionsModel: Sendable, Equatable {
    let definitions: [PackageDefinition]
    var containers: [ContainerRecord] = []
    var selectedID: String? = nil
}

struct PackageDefinitionsView: View {
    @Binding var model: PackageDefinitionsModel
    let canWrite: Bool
    let copy: Copy
    let add: () -> Void
    let archive: (PackageDefinition) -> Void

    struct Copy: Sendable {
        let title = DeliveryText(key: "packages.title", fallback: "Packages")
        let add = DeliveryText(key: "packages.add", fallback: "Add package")
        let volume = DeliveryText(key: "packages.volume", fallback: "Volume")
        let material = DeliveryText(key: "packages.material", fallback: "Material")
        let returnable = DeliveryText(key: "packages.returnable", fallback: "Returnable")
        let singleUse = DeliveryText(key: "packages.single_use", fallback: "Single use")
        let usage = DeliveryText(key: "packages.usage", fallback: "Usage")
        let archive = DeliveryText(key: "packages.archive", fallback: "Archive")
        let empty = DeliveryText(key: "packages.empty", fallback: "No package types")
    }

    var body: some View {
        DeliveryScreen(title: copy.title, accessibilityID: "screen.e59") {
            if model.definitions.isEmpty {
                ContentUnavailableView(copy.empty.localized(), systemImage: "shippingbox")
            } else {
                NavigationSplitView {
                    packageList
                } detail: {
                    packageDetail
                }
                .navigationBarTitleDisplayMode(.inline)
            }
        }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button(action: add) {
                    Label(copy.add.localized(), systemImage: "plus")
                }
                .disabled(!canWrite)
                .accessibilityIdentifier("e59.add")
            }
        }
    }

    private var packageList: some View {
        List(model.definitions, selection: $model.selectedID) { package in
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(package.name)
                    .font(.body.weight(.medium))
                Text("\(package.kind.name.localized()) · \(package.volume)")
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
            .tag(package.id)
            .accessibilityIdentifier("e59.package.\(package.id)")
        }
    }

    @ViewBuilder
    private var packageDetail: some View {
        if let selected = model.definitions.first(where: { $0.id == model.selectedID }) {
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                    Text(selected.name)
                        .font(.title2.bold())
                    DeliveryFieldGrid(fields: detailFields(selected))
                    if let usage = selected.usageSummary {
                        GroupBox(copy.usage.localized()) {
                            Text(usage)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                    Button(copy.archive.localized()) { archive(selected) }
                        .buttonStyle(.gristoraDestructive)
                        .disabled(!canWrite)
                        .accessibilityIdentifier("e59.archive")
                }
            }
        } else {
            ContentUnavailableView(copy.title.localized(), systemImage: "shippingbox")
        }
    }

    private func detailFields(_ package: PackageDefinition) -> [DeliveryLabelValue] {
        [
            DeliveryLabelValue(
                id: "volume",
                label: copy.volume,
                value: package.volume
            ),
            DeliveryLabelValue(
                id: "material",
                label: copy.material,
                value: package.material
            ),
            DeliveryLabelValue(
                id: "reuse",
                label: copy.returnable,
                value: package.returnable ? copy.returnable.localized() : copy.singleUse.localized()
            ),
        ]
    }
}

#if DEBUG
#Preview("E59 · 13-inch landscape") {
    @Previewable @State var model = PackageDefinitionsModel(
        definitions: [
            PackageDefinition(
                id: "bottle",
                kind: .bottle,
                name: "Bottle 0.33 L",
                volume: "0.33 L",
                material: "Glass",
                returnable: false,
                usageSummary: nil
            ),
            PackageDefinition(
                id: "keg",
                kind: .keg,
                name: "Keg 30 L",
                volume: "30 L",
                material: "Stainless steel",
                returnable: true,
                usageSummary: "48 packages · 1,440 L in the last 30 days"
            ),
        ],
        selectedID: "keg"
    )
    NavigationStack {
        PackageDefinitionsView(
            model: $model,
            canWrite: true,
            copy: .init(),
            add: {},
            archive: { _ in }
        )
    }
}
#endif
