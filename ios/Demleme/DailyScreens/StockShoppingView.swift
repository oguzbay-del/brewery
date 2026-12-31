import SwiftUI

/// E07 (`pane-inv`): shopping list, stock totals and lots. Receive, count and check off are the
/// short actions of the iPhone; the iPad uses the same view.
struct StockShoppingView: View {
    @State private var store: StockShoppingStore
    @State private var form: StockForm?
    /// The lot of the open correction form.
    @State private var correcting: StockLotRow?
    @State private var scansCount = false
    @State private var noLotMatch = false
    @State private var scannedCode: String?
    @State private var lotChoices: [StockLotRow] = []
    @State private var choosesLot = false
    /// True when the session has `stock.move`. The server checks each write again.
    @State private var canMove = false
    private let workspace: WorkspaceResolver
    private let corrections: any StockCorrectionService

    init(live: AppLive) {
        workspace = live.workspace
        corrections = LiveStockCorrectionService(api: live.api, workspace: live.workspace)
        let service = LiveStockShoppingService(api: live.api, workspace: live.workspace)
        _store = State(initialValue: StockShoppingStore(service: service, register: .shared))
    }

    var body: some View {
        DailyLoadView(load: store.load, retry: { Task { await store.reload() } }, content: { list($0) })
            .navigationTitle(UiText.text("daily.stock_title"))
            .accessibilityAddTraits(.isHeader)
            .task {
                canMove = (try? await workspace.context())?.permissions.contains("stock.move") ?? false
                await store.reload()
            }
            .toolbar {
                if canMove {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            noLotMatch = false
                            scansCount = true
                        } label: {
                            Label(UiText.text("scan.barcode_count"), systemImage: "barcode.viewfinder")
                        }
                        .accessibilityIdentifier("e07.barcode_count")
                    }
                }
            }
            .sheet(
                isPresented: $scansCount,
                onDismiss: { findScannedLot() },
                content: { BarcodeCaptureView { scannedCode = $0 } }
            )
            .confirmationDialog(
                chooseTitle,
                isPresented: $choosesLot,
                titleVisibility: .visible
            ) {
                ForEach(lotChoices) { row in
                    Button(Self.choice(row)) { openCount(row) }
                }
            }
            .sheet(item: $form) { form in
                StockFormView(form: form, store: store)
            }
            .sheet(item: $correcting) { lot in
                StockCorrectionView(lot: lot, service: corrections) {
                    Task { await store.reload() }
                }
            }
            .accessibilityIdentifier("e07.screen")
    }

    private func list(_ data: StockShopping) -> some View {
        List {
            if let message = store.failureMessage {
                Callout(tone: .error, title: message)
            }
            if noLotMatch {
                Callout(tone: .warning, title: UiText.text("scan.barcode_no_match"))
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

    /// Runs after the scanner closed: one sheet at a time.
    private func findScannedLot() {
        guard let code = scannedCode else { return }
        scannedCode = nil
        Task { await count(barcode: code) }
    }

    /// One lot opens its count form; with more lots the user chooses.
    private func count(barcode: String) async {
        guard let rows = await store.lots(barcode: barcode) else { return }
        noLotMatch = rows.isEmpty
        if rows.count == 1, let row = rows.first {
            openCount(row)
        } else if !rows.isEmpty {
            lotChoices = rows
            choosesLot = true
        }
    }

    /// A lot code can name more than one lot. A product number names the lots of one ingredient.
    private var chooseTitle: String {
        guard let first = lotChoices.first else { return "" }
        let sameCode = lotChoices.allSatisfy { $0.lotCode.caseInsensitiveCompare(first.lotCode) == .orderedSame }
        return sameCode ? UiText.text("scan.barcode_choose") : first.name
    }

    private static func choice(_ row: StockLotRow) -> String {
        [row.name, row.lotCode, amount(row.quantity, row.unit)].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private func openCount(_ row: StockLotRow) {
        store.startDraft()
        form = .count(row)
    }

    private func shopping(_ rows: [ShoppingRow]) -> some View {
        Section(UiText.text("daily.stock_shopping")) {
            if rows.isEmpty {
                Text(UiText.text("daily.stock_shopping_empty"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(rows) { row in
                Toggle(isOn: checked(row)) {
                    LabeledContent {
                        Text(Self.amount(row.quantity, row.unit))
                            .font(.body.monospacedDigit())
                            .multilineTextAlignment(.trailing)
                    } label: {
                        Label(row.name, systemImage: Self.rowIcon)
                    }
                }
                .toggleStyle(.switch)
                .disabled(store.isSaving)
                .swipeActions {
                    receiveButton(ingredientID: row.ingredientID, name: row.name, unit: row.unit)
                }
                .contextMenu {
                    receiveButton(ingredientID: row.ingredientID, name: row.name, unit: row.unit)
                }
                // No `.combine` here: the row stays a switch for VoiceOver.
                .accessibilityLabel(UpliftAccessibility.shoppingName(
                    name: row.name,
                    amount: Self.amount(row.quantity, row.unit),
                    checked: row.checked
                ))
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
                    LabeledContent {
                        Text(Self.amount(row.quantity, row.unit))
                            .font(.body.monospacedDigit())
                            .multilineTextAlignment(.trailing)
                    } label: {
                        Text(row.name)
                    }
                    receiveButton(ingredientID: row.ingredientID, name: row.name, unit: row.unit)
                        .labelStyle(.iconOnly)
                        .buttonStyle(.borderless)
                        .frame(minWidth: UpliftLabels.minTap, minHeight: UpliftLabels.minTap)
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
                            .font(.body.monospacedDigit())
                            .multilineTextAlignment(.trailing)
                    } label: {
                        Text(row.name)
                        Text(row.lotCode)
                    }
                    Button {
                        openCount(row)
                    } label: {
                        Label(UiText.text("stock_receiving.count_title"), systemImage: "number")
                    }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.borderless)
                    .frame(minWidth: UpliftLabels.minTap, minHeight: UpliftLabels.minTap)
                    .accessibilityLabel(UpliftAccessibility.countName(ingredient: row.name, lot: row.lotCode))
                    .accessibilityHint(UpliftAccessibility.countHint())
                    .accessibilityIdentifier("e07.count.\(row.id)")
                    if canMove { correctButton(row) }
                }
            }
        }
    }

    /// Opens the stock correction of one lot (loss, damage or a wrong record).
    private func correctButton(_ row: StockLotRow) -> some View {
        Button {
            correcting = row
        } label: {
            Label(RecordText.text("stock_correction.open", ["lot": row.lotCode]), systemImage: "plusminus")
        }
        .labelStyle(.iconOnly)
        .buttonStyle(.borderless)
        .frame(minWidth: UpliftLabels.minTap, minHeight: UpliftLabels.minTap)
        .accessibilityIdentifier("e07.correct.\(row.id)")
    }

    private func receiveButton(ingredientID: String, name: String, unit: String) -> some View {
        Button {
            store.startDraft()
            form = StockForm(kind: .receive, targetID: ingredientID, title: name, unit: unit)
        } label: {
            Label(UiText.text("stock_receiving.receive"), systemImage: "tray.and.arrow.down")
        }
        .frame(minWidth: UpliftLabels.minTap, minHeight: UpliftLabels.minTap)
        .accessibilityLabel(UpliftLabels.receiveName(ingredient: name))
        .accessibilityHint(UpliftLabels.receiveHint())
        .accessibilityIdentifier("e07.receive.\(ingredientID)")
    }

    private func checked(_ row: ShoppingRow) -> Binding<Bool> {
        Binding(
            get: { row.checked },
            set: { value in Task { await store.setChecked(value, item: row) } }
        )
    }

    /// One labeled row icon for shopping, totals and lots.
    static let rowIcon = "shippingbox"

    static func amount(_ quantity: Double, _ unit: String, locale: KatalogLocale = .device) -> String {
        guard unit == "count" else { return UiText.quantity(quantity, unitCode: unit, locale: locale) }
        let label = UiText.text("stock_receiving.unit_count", locale: locale)
        return SummaryCard.figure(UiText.number(quantity, locale: locale), unit: label)
    }

    /// True when the amount string keeps the unit on the same line as the number.
    static func amountKeepsUnit(_ quantity: Double, _ unit: String, locale: KatalogLocale = .device) -> Bool {
        amount(quantity, unit, locale: locale).contains(SummaryCard.unitSeparator)
    }
}

extension StockShoppingView {
    /// VoiceOver names for stock rows. Catalog has no key for these phrases (#2191).
    enum UpliftAccessibility {
        static func shoppingName(
            name: String, amount: String, checked: Bool, locale: KatalogLocale = .device
        ) -> String {
            let state = checked
                ? (locale == .tr ? "alındı" : "received")
                : (locale == .tr ? "alınmadı" : "not received")
            return "\(name), \(amount), \(state)"
        }

        static func receiveName(ingredient: String, locale: KatalogLocale = .device) -> String {
            locale == .tr ? "\(ingredient) için teslim al" : "Receive for \(ingredient)"
        }

        static func receiveHint(locale: KatalogLocale = .device) -> String {
            locale == .tr
                ? "Bu malzeme için mal kabul formunu açar."
                : "Opens the receive form for this ingredient."
        }

        static func countName(ingredient: String, lot: String, locale: KatalogLocale = .device) -> String {
            locale == .tr ? "\(ingredient), lot \(lot) için sayım" : "Count \(ingredient), lot \(lot)"
        }

        static func countHint(locale: KatalogLocale = .device) -> String {
            locale == .tr ? "Bu lot için sayım formunu açar." : "Opens the count form for this lot."
        }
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

    /// The count of one lot; the title shows the lot code.
    static func count(_ lot: StockLotRow) -> StockForm {
        let title = lot.lotCode.isEmpty ? lot.name : "\(lot.name) · \(lot.lotCode)"
        return StockForm(kind: .count, targetID: lot.id, title: title, unit: lot.unit)
    }

    /// `nil` until the typed quantity is usable. A receipt and a consumption need more than zero.
    func write(quantityText: String, note: String, expiresOn: String? = nil, locale: Locale = .current) -> StockWrite? {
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
            return .receive(
                ingredientID: targetID,
                unit: unit,
                quantity: quantity,
                lotCode: trimmed,
                expiresOn: expiresOn
            )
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
    @State private var scansBarcode = false
    @State private var expiresOn: String?
    @State private var barcodeHasNoLot = false
    /// The product number of the scanned barcode. A saved receipt names its ingredient.
    @State private var gtin: String?

    init(form: StockForm, store: StockShoppingStore, onSaved: @escaping @MainActor () async -> Void = {}) {
        self.form = form
        self.store = store
        self.onSaved = onSaved
    }

    private var write: StockWrite? {
        form.write(quantityText: quantity, note: note, expiresOn: expiresOn)
    }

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
                if form.kind == .receive {
                    barcodeSection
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
        .sheet(isPresented: $scansBarcode) {
            BarcodeCaptureView { apply(SupplierBarcode.read($0)) }
        }
    }

    /// The supplier barcode fills the lot code and the best-before day. The user saves.
    private var barcodeSection: some View {
        Section {
            Button(UiText.text("scan.barcode_receipt")) { scansBarcode = true }
                .accessibilityIdentifier("e07.form.barcode")
            if barcodeHasNoLot {
                Text(UiText.text("scan.barcode_no_lot"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            if let expiresOn {
                LabeledContent(UiText.text("scan.barcode_expires"), value: expiresOn)
                Button(UiText.text("scan.barcode_expires_remove")) { self.expiresOn = nil }
            }
        }
    }

    private func apply(_ barcode: SupplierBarcode) {
        barcodeHasNoLot = barcode.lotCode == nil
        if let lotCode = barcode.lotCode { note = lotCode }
        expiresOn = barcode.expiresOn
        gtin = barcode.gtin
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
        if form.kind == .receive, let gtin { await store.link(gtin: gtin, ingredientID: form.targetID) }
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
