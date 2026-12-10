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
                ForEach(fields) { field in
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

    private func reload() async {
        var next = request
        next.query = Self.searchQuery(for: route.screen, typed: query)
        await store.load(route: route, request: next)
    }
}
