import SwiftUI

/// E07 (`pane-inv`): shopping list, stock totals and lots. Receive, count and check off are the
/// short actions of the iPhone; the iPad uses the same view.
struct StockShoppingView: View {
    @State private var store: StockShoppingStore
    @State private var form: StockForm?

    init(live: AppLive) {
        let service = LiveStockShoppingService(api: live.api, workspace: live.workspace)
        _store = State(initialValue: StockShoppingStore(service: service))
    }

    var body: some View {
        DailyLoadView(load: store.load, retry: { Task { await store.reload() } }, content: { list($0) })
            .navigationTitle(UiText.text("daily.stock_title"))
            .task { await store.reload() }
            .sheet(item: $form) { form in
                StockFormView(form: form, store: store)
            }
            .accessibilityIdentifier("e07.screen")
    }

    private func list(_ data: StockShopping) -> some View {
        List {
            if let message = store.failureMessage {
                Callout(tone: .error, title: message)
            }
            ForEach(data.negative) { row in
                Callout(
                    tone: .warning,
                    title: UiText.text(
                        "stock_receiving.negative_stock",
                        ["ingredient": row.name, "quantity": Self.amount(row.quantity, row.unit)]
                    )
                )
            }
            shopping(data.shopping)
            totals(data.totals)
            lots(data.lots)
        }
        .listStyle(.insetGrouped)
        .refreshable { await store.reload() }
    }

    private func shopping(_ rows: [ShoppingRow]) -> some View {
        Section(UiText.text("daily.stock_shopping")) {
            if rows.isEmpty {
                Text(UiText.text("daily.stock_shopping_empty"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(rows) { row in
                Toggle(isOn: checked(row)) {
                    Text(row.name)
                    Text(Self.amount(row.quantity, row.unit))
                }
                .disabled(store.isSaving)
                .swipeActions {
                    receiveButton(ingredientID: row.ingredientID, name: row.name, unit: row.unit)
                }
                .contextMenu {
                    receiveButton(ingredientID: row.ingredientID, name: row.name, unit: row.unit)
                }
                .accessibilityIdentifier("e07.shopping.\(row.id)")
            }
        }
    }

    private func totals(_ rows: [StockTotalRow]) -> some View {
        Section(UiText.text("daily.stock_totals")) {
            if rows.isEmpty {
                Text(UiText.text("stock_receiving.no_lots"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(rows) { row in
                HStack {
                    LabeledContent(row.name, value: Self.amount(row.quantity, row.unit))
                    receiveButton(ingredientID: row.ingredientID, name: row.name, unit: row.unit)
                        .labelStyle(.iconOnly)
                        .buttonStyle(.borderless)
                        .frame(minWidth: 44, minHeight: 44)
                }
            }
        }
    }

    private func lots(_ rows: [StockLotRow]) -> some View {
        Section(UiText.text("inventory.lots")) {
            ForEach(rows) { row in
                HStack {
                    LabeledContent {
                        Text(Self.amount(row.quantity, row.unit))
                    } label: {
                        Text(row.name)
                        Text(row.lotCode)
                    }
                    Button {
                        store.startDraft()
                        form = StockForm(kind: .count, targetID: row.id, title: row.name, unit: row.unit)
                    } label: {
                        Label(UiText.text("stock_receiving.count_title"), systemImage: "number")
                    }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.borderless)
                    .frame(minWidth: 44, minHeight: 44)
                    .accessibilityIdentifier("e07.count.\(row.id)")
                }
            }
        }
    }

    private func receiveButton(ingredientID: String, name: String, unit: String) -> some View {
        Button {
            store.startDraft()
            form = StockForm(kind: .receive, targetID: ingredientID, title: name, unit: unit)
        } label: {
            Label(UiText.text("stock_receiving.receive"), systemImage: "tray.and.arrow.down")
        }
        .accessibilityIdentifier("e07.receive.\(ingredientID)")
    }

    private func checked(_ row: ShoppingRow) -> Binding<Bool> {
        Binding(
            get: { row.checked },
            set: { value in Task { await store.setChecked(value, item: row) } }
        )
    }

    static func amount(_ quantity: Double, _ unit: String, locale: KatalogLocale = .device) -> String {
        guard unit == "count" else { return UiText.quantity(quantity, unitCode: unit, locale: locale) }
        let label = UiText.text("stock_receiving.unit_count", locale: locale)
        return "\(UiText.number(quantity, locale: locale)) \(label)"
    }
}

/// The open receive or count form.
struct StockForm: Identifiable, Equatable, Sendable {
    enum Kind: String, Sendable {
        case receive
        case count
        case consume
    }

    let kind: Kind
    /// The ingredient of a receipt, or the lot of a count or a consumption.
    let targetID: String
    let title: String
    let unit: String

    var id: String { "\(kind.rawValue)-\(targetID)" }

    /// `nil` until the typed quantity is usable. A receipt and a consumption need more than zero.
    func write(quantityText: String, note: String, locale: Locale = .current) -> StockWrite? {
        guard let quantity = DailyInput.amount(quantityText, locale: locale), quantity >= 0 else { return nil }
        let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
        switch kind {
        case .count:
            return .count(lotID: targetID, quantity: quantity, reason: trimmed)
        case .consume:
            guard quantity > 0 else { return nil }
            return .consume(lotID: targetID, quantity: quantity, reason: trimmed)
        case .receive:
            guard quantity > 0 else { return nil }
            return .receive(ingredientID: targetID, unit: unit, quantity: quantity, lotCode: trimmed)
        }
    }
}

/// The receive, count or consume form. Each write needs a confirmation.
struct StockFormView: View {
    let form: StockForm
    let store: StockShoppingStore
    private let onSaved: @MainActor () async -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var quantity = ""
    @State private var note = ""
    @State private var confirms = false
    @State private var failureMessage: String?

    init(form: StockForm, store: StockShoppingStore, onSaved: @escaping @MainActor () async -> Void = {}) {
        self.form = form
        self.store = store
        self.onSaved = onSaved
    }

    private var write: StockWrite? { form.write(quantityText: quantity, note: note) }

    var body: some View {
        NavigationStack {
            Form {
                if let failureMessage {
                    Callout(tone: .error, title: failureMessage)
                }
                Section(sectionTitle) {
                    TextField(UiText.text(quantityKey), text: $quantity)
                        .keyboardType(.decimalPad)
                    TextField(UiText.text(noteKey), text: $note)
                }
            }
            .navigationTitle(UiText.text(titleKey))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("scan.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(UiText.text("daily.save")) { confirms = true }
                        .disabled(store.isSaving || write == nil)
                        .accessibilityIdentifier("e07.form.save")
                }
            }
            .confirmationDialog(UiText.text(confirmKey), isPresented: $confirms, titleVisibility: .visible) {
                confirmButtons
            }
        }
    }

    @ViewBuilder
    private var confirmButtons: some View {
        if isRepeat {
            Button(UiText.text("daily.stock_repeat_retry")) {
                Task { await submit(.retry) }
            }
            Button(UiText.text("daily.stock_repeat_new")) {
                Task { await submit(.newMovement) }
            }
        } else {
            Button(UiText.text(titleKey)) {
                Task { await submit(nil) }
            }
        }
    }

    /// The form closes only after a saved write; after a failure it keeps the typed values.
    private func submit(_ repeating: StockRepeat?) async {
        guard !store.isSaving, let write else { return }
        guard await store.send(write, repeating: repeating) else {
            failureMessage = store.failureMessage ?? UiText.text("daily.save_failed")
            return
        }
        await onSaved()
        dismiss()
    }

    private var isRepeat: Bool {
        guard let write else { return false }
        return store.isUnanswered(write)
    }

    private var confirmKey: String {
        isRepeat ? "daily.stock_repeat_title" : "daily.stock_confirm"
    }

    /// The name, and the unit of the lot when it is known.
    private var sectionTitle: String {
        guard !form.unit.isEmpty else { return form.title }
        let unit = form.unit == "count" ? UiText.text("stock_receiving.unit_count") : form.unit
        return "\(form.title) (\(unit))"
    }

    private var titleKey: String {
        switch form.kind {
        case .receive: "stock_receiving.receipt_title"
        case .count: "stock_receiving.count_title"
        case .consume: "scan.short_deduct"
        }
    }

    private var quantityKey: String {
        switch form.kind {
        case .receive: "stock_receiving.quantity"
        case .count: "daily.stock_counted"
        case .consume: "daily.stock_used"
        }
    }

    private var noteKey: String {
        form.kind == .receive ? "stock_receiving.lot_code" : "daily.stock_reason"
    }
}
