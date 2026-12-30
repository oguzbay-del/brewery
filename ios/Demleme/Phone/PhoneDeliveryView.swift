import SwiftUI

struct PhoneDeliveryView: View {
    let route: PhoneDeliveryRoute
    let text: PhoneDeliveryText
    let fields: [PhoneDeliveryField]
    let operation: String?
    let store: PhoneDeliveryStore
    let request: PhoneDeliveryRequest
    /// The screen of an E36 result. `nil` makes no result a button.
    let destination: ((SearchRecordTarget) -> AnyView)?

    @State private var values: [String: String]
    @State private var query: String
    @State private var selectedKind: String?
    @State private var scanning = false

    /// The form value that a scanned barcode fills on E31.
    private static let lotCodeField = "lot_code"

    /// Recipe contract kind values that E33 shows.
    private static let recipeKinds = ["mead", "cider", "seltzer"]

    init(
        route: PhoneDeliveryRoute,
        text: PhoneDeliveryText,
        fields: [PhoneDeliveryField] = [],
        operation: String? = nil,
        store: PhoneDeliveryStore,
        request: PhoneDeliveryRequest = PhoneDeliveryRequest(),
        destination: ((SearchRecordTarget) -> AnyView)? = nil
    ) {
        self.destination = destination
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
        _selectedKind = State(initialValue: request.kind)
    }

    /// A screen accepts a query only when its read operations contain `search`.
    static func supportsSearch(_ screen: PhoneDeliveryScreen) -> Bool {
        screen.readOperations.contains("search")
    }

    /// The server applies the permission check. The device only sends the typed text.
    static func searchQuery(for screen: PhoneDeliveryScreen, typed: String) -> String {
        guard supportsSearch(screen) else { return "" }
        return typed.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var body: some View {
        content
            .navigationTitle(text.title)
            .background(DemlemeColor.bg.ignoresSafeArea())
            .dynamicTypeSize(...DynamicTypeSize.accessibility5)
            .accessibilityIdentifier(route.screen.accessibilityIdentifier)
            .newRetryDraft("stock_receive", "equipment_wizard")
            .task { await reload() }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(UiText.text("daily.loading"))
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
                if route.screen == .e33 {
                    recipeKindFilter
                }

                searchField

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
}

extension PhoneDeliveryView {
    /// Kind filter for E33. The server applies the filter through `recipe_list`.
    private var recipeKindFilter: some View {
        Picker(selection: kindSelection) {
            Text(UiText.text("containers.filter_all"))
                .tag(Optional<String>.none)
            ForEach(Self.recipeKinds, id: \.self) { kind in
                Text(Self.recipeKindLabel(kind))
                    .tag(Optional(kind))
            }
        } label: {
            EmptyView()
        }
        .pickerStyle(.segmented)
        .accessibilityIdentifier("phone.\(screenID).kind_filter")
    }

    private var kindSelection: Binding<String?> {
        Binding(
            get: { selectedKind },
            set: { selectKind($0) }
        )
    }

    private static func recipeKindLabel(_ kind: String) -> String {
        switch kind {
        case "mead": UiText.text("alternative_recipe.kind_mead")
        case "cider": UiText.text("alternative_recipe.kind_cider")
        case "seltzer": UiText.text("alternative_recipe.kind_seltzer")
        default: kind
        }
    }

    /// Global search field. Only a search screen shows it.
    @ViewBuilder
    private var searchField: some View {
        if Self.supportsSearch(route.screen) {
            TextField(
                text.searchPlaceholder ?? "",
                text: $query,
                prompt: text.searchPlaceholder.map { Text(verbatim: $0) }
            )
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .submitLabel(.search)
            .onSubmit { Task { await reload() } }
            .accessibilityLabel(searchFieldLabel)
            .accessibilityIdentifier("phone.\(screenID).search")
        }
    }

    private var searchFieldLabel: Text {
        if let placeholder = text.searchPlaceholder {
            return Text(verbatim: placeholder)
        }
        return Text(verbatim: text.title)
    }

    /// Only an E36 result with a screen is a button.
    @ViewBuilder
    private func rowView(_ row: PhoneDeliveryRow) -> some View {
        if route.screen == .e36, let destination, let target = SearchRecordTarget(rowID: row.id) {
            NavigationLink {
                destination(target)
            } label: {
                rowContent(row)
            }
            .accessibilityIdentifier("phone.\(screenID).row.\(row.id)")
        } else {
            rowContent(row)
                .accessibilityIdentifier("phone.\(screenID).row.\(row.id)")
        }
    }

    private func rowContent(_ row: PhoneDeliveryRow) -> some View {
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
        // A read-only screen such as E27 never shows a write control.
        guard route.screen.mode != .readOnly else { return false }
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

    private func selectKind(_ kind: String?) {
        selectedKind = kind
        var next = request
        next.query = Self.searchQuery(for: route.screen, typed: query)
        next.kind = kind
        Task { await store.load(route: route, request: next) }
    }

    private func reload() async {
        var next = request
        next.query = Self.searchQuery(for: route.screen, typed: query)
        if route.screen == .e33 {
            next.kind = selectedKind
        }
        await store.load(route: route, request: next)
    }
}
