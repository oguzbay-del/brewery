import SwiftUI

struct PhoneDeliveryView: View {
    let route: PhoneDeliveryRoute
    let text: PhoneDeliveryText
    let fields: [PhoneDeliveryField]
    let operation: String?
    let store: PhoneDeliveryStore
    let request: PhoneDeliveryRequest

    @State private var values: [String: String]
    @State private var query: String
    @State private var scanning = false

    /// The form value that a scanned barcode fills on E31.
    private static let lotCodeField = "lot_code"

    init(
        route: PhoneDeliveryRoute,
        text: PhoneDeliveryText,
        fields: [PhoneDeliveryField] = [],
        operation: String? = nil,
        store: PhoneDeliveryStore,
        request: PhoneDeliveryRequest = PhoneDeliveryRequest()
    ) {
        self.route = route
        self.text = text
        self.fields = fields
        self.operation = operation
        self.store = store
        self.request = request
        _values = State(
            initialValue: Dictionary(
                uniqueKeysWithValues: fields.map { ($0.id, "") }
            )
        )
        _query = State(initialValue: request.query)
    }

    var body: some View {
        content
            .navigationTitle(text.title)
            .background(DemlemeColor.bg.ignoresSafeArea())
            .dynamicTypeSize(...DynamicTypeSize.accessibility5)
            .accessibilityIdentifier(route.screen.accessibilityIdentifier)
            .task { await reload() }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("phone.delivery.loading")
        case let .ready(snapshot):
            ready(snapshot)
        case let .failed(message):
            PhoneStateView(
                content: PhoneStateContent(
                    kind: .error,
                    title: text.errorTitle,
                    message: message,
                    actionTitle: text.retryTitle
                ),
                action: { Task { await reload() } }
            )
        }
    }

    @ViewBuilder
    private func ready(_ snapshot: PhoneDeliverySnapshot) -> some View {
        if snapshot.isEmpty, route.screen == .e29 {
            Form {
                actionForm
            }
        } else {
            List {
                if let searchPlaceholder = text.searchPlaceholder {
                    TextField(searchPlaceholder, text: $query)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .submitLabel(.search)
                        .onSubmit { Task { await reload() } }
                        .accessibilityIdentifier("phone.\(screenID).search")
                }

                if snapshot.isEmpty {
                    PhoneStateView(
                        content: PhoneStateContent(
                            kind: .empty,
                            title: text.emptyTitle,
                            message: text.emptyMessage,
                            actionTitle: nil
                        ),
                        action: nil
                    )
                    .listRowBackground(Color.clear)
                } else {
                    ForEach(snapshot.rows) { row in
                        rowView(row)
                    }
                }

                if hasAction {
                    actionForm
                }
            }
            .listStyle(.insetGrouped)
            .refreshable { await reload() }
        }
    }

    private func rowView(_ row: PhoneDeliveryRow) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
                Text(row.title)
                    .font(.headline)
                Spacer(minLength: 0)
                if let value = row.value {
                    Text(value)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(DemlemeColor.label2)
                        .multilineTextAlignment(.trailing)
                }
            }
            if let detail = row.detail, !detail.isEmpty {
                Text(detail)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
        .padding(.vertical, DemlemeMetric.space1)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("phone.\(screenID).row.\(row.id)")
    }

    @ViewBuilder
    private var actionForm: some View {
        if hasAction {
            Section {
                barcodeField
                ForEach(actionFields) { field in
                    TextField(
                        field.label,
                        text: Binding(
                            get: { values[field.id] ?? "" },
                            set: { values[field.id] = $0 }
                        ),
                        prompt: Text(field.placeholder)
                    )
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("phone.\(screenID).field.\(field.id)")
                }
                Button(text.actionTitle ?? "") {
                    Task {
                        await store.perform(
                            route: route,
                            operation: operation ?? "",
                            values: values
                        )
                    }
                }
                .buttonStyle(.gristoraPrimary)
                .disabled(!actionIsComplete)
                .accessibilityIdentifier("phone.\(screenID).action")
            }
        }
    }

    /// Barcode input for the E31 short action. Other screens show no barcode row.
    ///
    /// The scan only fills the form value. The server receives the quantity through
    /// `stock_receive`; the device never changes the stock.
    @ViewBuilder
    private var barcodeField: some View {
        if route.screen == .e31 {
            TextField(
                UiText.text("scan.code_label"),
                text: Binding(
                    get: { values[Self.lotCodeField] ?? "" },
                    set: { values[Self.lotCodeField] = $0 }
                ),
                prompt: Text(UiText.text("scan.code_placeholder"))
            )
            .textInputAutocapitalization(.characters)
            .autocorrectionDisabled()
            .submitLabel(.done)
            .accessibilityIdentifier("phone.\(screenID).barcode")
            scanner
        }
    }

    @ViewBuilder
    private var scanner: some View {
        if DataScannerView.isAvailable {
            if scanning {
                DataScannerView { code in
                    scanning = false
                    values[Self.lotCodeField] = code.trimmingCharacters(in: .whitespacesAndNewlines)
                }
                .frame(height: 220)
                .clipShape(RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
                .accessibilityIdentifier("phone.\(screenID).camera_view")
                Button(UiText.text("scan.camera_close")) { scanning = false }
                    .accessibilityIdentifier("phone.\(screenID).camera_close")
            } else {
                Button(UiText.text("scan.camera")) { scanning = true }
                    .accessibilityIdentifier("phone.\(screenID).camera")
            }
        } else {
            Text(UiText.text("scan.camera_unavailable"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .accessibilityIdentifier("phone.\(screenID).camera_unavailable")
        }
    }

    /// E31 enters the lot code in the barcode row above, so drop a duplicate field.
    private var actionFields: [PhoneDeliveryField] {
        guard route.screen == .e31 else { return fields }
        return fields.filter { $0.id != Self.lotCodeField }
    }

    private var hasAction: Bool {
        guard let operation else { return false }
        return PhoneDeliveryActionPolicy.permits(operation: operation, for: route.screen)
            && text.actionTitle != nil
    }

    private var actionIsComplete: Bool {
        fields.allSatisfy {
            !(values[$0.id]?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ?? true)
        }
    }

    private var screenID: String {
        route.screen.rawValue.lowercased()
    }

    private func reload() async {
        var next = request
        next.query = query
        await store.load(route: route, request: next)
    }
}
