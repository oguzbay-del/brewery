import Foundation
import SwiftUI

enum DeliveryScreenState<Value: Sendable>: Sendable {
    case loading
    case empty
    case failed(requestID: String?)
    case ready(Value)
}

struct DeliveryText: Sendable, Equatable {
    let key: String
    let fallback: String

    func localized(_ locale: KatalogLocale = .device) -> String {
        UiText.text(key, locale: locale, fallback: fallback)
    }
}

enum DeliveryViewport: Sendable, Equatable {
    case compact
    case regular

    init(horizontalSizeClass: UserInterfaceSizeClass?) {
        self = horizontalSizeClass == .compact ? .compact : .regular
    }

    var columnCount: Int {
        self == .compact ? 1 : 2
    }
}

struct DeliveryScreenReference: Sendable, Equatable {
    let key: String
    let conceptPanel: String
    let accessibilityID: String
    let hasCommonIPhoneModel: Bool
    let isOwnedByThisPackage: Bool
}

enum DeliveryScreenCatalogue {
    static let references: [DeliveryScreenReference] = [
        reference("E52", "pane-ci"),
        reference("E53", "pane-wr"),
        reference("E54", "pane-cl"),
        reference("E55", "pane-op", iPhone: false),
        reference("E56", "pane-dz", iPhone: false),
        reference("E57", "pane-nt"),
        reference("E58", "pane-md"),
        reference("E59", "pane-kp"),
        reference("E60", "pane-gz", owned: false),
        reference("E61", "pane-bk", iPhone: true, owned: false),
    ]

    private static func reference(
        _ key: String,
        _ panel: String,
        iPhone: Bool = true,
        owned: Bool = true
    ) -> DeliveryScreenReference {
        DeliveryScreenReference(
            key: key,
            conceptPanel: panel,
            accessibilityID: "screen.\(key.lowercased())",
            hasCommonIPhoneModel: iPhone,
            isOwnedByThisPackage: owned
        )
    }
}

struct DeliveryLabelValue: Identifiable, Sendable, Equatable {
    let id: String
    let label: DeliveryText
    let value: String
    let unit: String?

    init(id: String, label: DeliveryText, value: String, unit: String? = nil) {
        self.id = id
        self.label = label
        self.value = value
        self.unit = unit
    }
}

struct DeliveryEditableField: Identifiable, Sendable, Equatable {
    let id: String
    let label: DeliveryText
    var value: String
    let unit: String?

    init(id: String, label: DeliveryText, value: String, unit: String? = nil) {
        self.id = id
        self.label = label
        self.value = value
        self.unit = unit
    }
}

struct DeliveryStateView<Value: Sendable, Content: View>: View {
    let state: DeliveryScreenState<Value>
    let loading: DeliveryText
    let empty: DeliveryText
    let failure: DeliveryText
    @ViewBuilder let content: (Value) -> Content

    var body: some View {
        switch state {
        case .loading:
            ProgressView(loading.localized())
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("delivery.state.loading")
        case .empty:
            ContentUnavailableView(
                empty.localized(),
                systemImage: "tray"
            )
            .accessibilityIdentifier("delivery.state.empty")
        case let .failed(requestID):
            VStack(spacing: DemlemeMetric.space2) {
                Image(systemName: "exclamationmark.triangle")
                    .accessibilityHidden(true)
                Text(failure.localized())
                    .font(.headline)
                if let requestID {
                    Text(requestID)
                        .font(.caption)
                        .textSelection(.enabled)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("delivery.state.failed")
        case let .ready(value):
            content(value)
        }
    }
}

struct DeliveryValueRow: View {
    let field: DeliveryLabelValue

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(field.label.localized())
                .font(.caption)
                .foregroundStyle(DemlemeColor.label2)
            HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space1) {
                Text(field.value)
                    .font(.body.weight(.medium))
                    .monospacedDigit()
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                if let unit = field.unit {
                    Text(unit)
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

struct DeliveryFieldGrid: View {
    let fields: [DeliveryLabelValue]
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    var body: some View {
        let columns = Array(
            repeating: GridItem(.flexible(minimum: 120), spacing: DemlemeMetric.space3),
            count: DeliveryViewport(horizontalSizeClass: horizontalSizeClass).columnCount
        )
        LazyVGrid(columns: columns, alignment: .leading, spacing: DemlemeMetric.space3) {
            ForEach(fields) { field in
                DeliveryValueRow(field: field)
                    .padding(DemlemeMetric.space3)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                    .background(
                        DemlemeColor.card,
                        in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
                    )
            }
        }
    }
}

struct DeliveryEditGrid: View {
    @Binding var fields: [DeliveryEditableField]
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    var body: some View {
        let columns = Array(
            repeating: GridItem(.flexible(minimum: 120), spacing: DemlemeMetric.space3),
            count: DeliveryViewport(horizontalSizeClass: horizontalSizeClass).columnCount
        )
        LazyVGrid(columns: columns, alignment: .leading, spacing: DemlemeMetric.space3) {
            ForEach($fields) { $field in
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(field.label.localized())
                        .font(.caption)
                        .foregroundStyle(DemlemeColor.label2)
                    HStack(spacing: DemlemeMetric.space1) {
                        TextField(field.label.localized(), text: $field.value)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                            .textFieldStyle(.roundedBorder)
                            .accessibilityIdentifier("delivery.input.\(field.id)")
                        if let unit = field.unit {
                            Text(unit)
                                .font(.footnote)
                                .foregroundStyle(DemlemeColor.label2)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

struct DeliveryScreen<Content: View>: View {
    let title: DeliveryText
    let accessibilityID: String
    @ViewBuilder let content: () -> Content

    var body: some View {
        content()
            .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: .infinity, alignment: .center)
            .background(DemlemeColor.bg)
            .navigationTitle(title.localized())
            .accessibilityIdentifier(accessibilityID)
    }
}

#if DEBUG
#Preview("Delivery foundation · light") {
    NavigationStack {
        DeliveryScreen(
            title: DeliveryText(key: "delivery.preview.title", fallback: "Delivery"),
            accessibilityID: "delivery.preview"
        ) {
            DeliveryFieldGrid(fields: [
                DeliveryLabelValue(
                    id: "name",
                    label: DeliveryText(key: "delivery.preview.name", fallback: "Name"),
                    value: "A very long production name for adaptive layout testing"
                ),
                DeliveryLabelValue(
                    id: "value",
                    label: DeliveryText(key: "delivery.preview.value", fallback: "Value"),
                    value: "1.052",
                    unit: "SG"
                ),
            ])
        }
    }
    .preferredColorScheme(.light)
}

#Preview("Delivery foundation · dark, accessibility") {
    NavigationStack {
        DeliveryStateView(
            state: DeliveryScreenState<String>.empty,
            loading: DeliveryText(key: "delivery.preview.loading", fallback: "Loading"),
            empty: DeliveryText(key: "delivery.preview.empty", fallback: "No records"),
            failure: DeliveryText(key: "delivery.preview.failure", fallback: "Could not load")
        ) { _ in
            EmptyView()
        }
    }
    .preferredColorScheme(.dark)
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}
#endif
