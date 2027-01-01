import Observation
import SwiftUI

/// The values of a stock correction (`stock_correction_create`): a signed difference or the
/// correct amount, with a reason. The server writes the movement and calculates the stock.
struct StockCorrection: Equatable, Sendable {
    enum Kind: String, CaseIterable, Identifiable, Sendable {
        case adjust
        case count

        var id: String { rawValue }
    }

    let lotID: String
    let kind: Kind
    let quantity: Double
    let unit: String
    let reason: String
}

/// The form values as typed.
struct StockCorrectionDraft: Equatable, Sendable {
    var kind = StockCorrection.Kind.adjust
    var quantityText = ""
    var reason = ""

    /// A keyboard can give the minus sign (U+2212) for a hyphen.
    private func amount(locale: Locale) -> Double? {
        let text = quantityText.replacingOccurrences(of: "\u{2212}", with: "-")
        guard let value = DailyInput.amount(text, locale: locale) else { return nil }
        switch kind {
        case .adjust: return value == 0 ? nil : value
        case .count: return value < 0 ? nil : value
        }
    }

    /// True when the amount field has text that is not a usable amount.
    func hasInvalidQuantity(locale: Locale = .current) -> Bool {
        quantityText.nonEmpty != nil && amount(locale: locale) == nil
    }

    /// `nil` until the amount is usable and the reason has text.
    func correction(of lot: StockLotRow, locale: Locale = .current) -> StockCorrection? {
        guard let quantity = amount(locale: locale), let text = reason.nonEmpty else { return nil }
        return StockCorrection(lotID: lot.id, kind: kind, quantity: quantity, unit: lot.unit, reason: text)
    }
}

protocol StockCorrectionService: Sendable {
    func correct(_ correction: StockCorrection) async throws
}

struct LiveStockCorrectionService: StockCorrectionService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var retryKeys = RetryKeys.shared

    func correct(_ correction: StockCorrection) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let body = Components.Schemas.CorrectionBody(
            lot_id: correction.lotID,
            movement: .init(
                kind: correction.kind.rawValue,
                quantity: correction.quantity,
                unit: correction.unit
            ),
            reason: correction.reason
        )
        let signature = try RetryKeys.Signature(
            operation: "stock_correction_create", workspaceID: workspaceID, body: body
        )
        let api = api
        try await retryKeys.send(signature) { idempotencyKey in
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.stock_correction_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(body)
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
    }
}

/// E07: corrects one lot. The user confirms the correction before the send.
struct StockCorrectionView: View {
    let lot: StockLotRow
    let service: any StockCorrectionService
    let onSaved: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var draft = StockCorrectionDraft()
    @State private var writer = RecordWriter()
    @State private var confirms = false

    var body: some View {
        NavigationStack {
            Form {
                if let failure = writer.failure {
                    Callout(tone: .error, title: RecordFailureText.saving(failure))
                        .accessibilityIdentifier("e07.correct.error")
                }
                lotSection
                correctionSection
            }
            .navigationTitle(RecordText.text("stock_correction.title"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(RecordText.text("record.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(RecordText.text("stock_correction.save")) { confirms = true }
                        .disabled(writer.isSaving || draft.correction(of: lot) == nil)
                        .accessibilityIdentifier("e07.correct.save")
                }
            }
            .confirmationDialog(
                UiText.text("daily.stock_confirm"),
                isPresented: $confirms,
                titleVisibility: .visible
            ) {
                Button(RecordText.text("stock_correction.save")) {
                    Task { await save() }
                }
            }
        }
        .newRetryDraft("stock_correction_create")
        .accessibilityIdentifier("e07.correct")
    }

    private var lotSection: some View {
        Section {
            LabeledContent {
                Text(StockShoppingView.amount(lot.quantity, lot.unit))
                    .font(.body.monospacedDigit())
            } label: {
                Text(lot.name)
                Text(lot.lotCode)
            }
        } footer: {
            Text(RecordText.text("stock_correction.hint"))
        }
    }

    private var correctionSection: some View {
        Section {
            Picker(RecordText.text("stock_correction.kind"), selection: $draft.kind) {
                ForEach(StockCorrection.Kind.allCases) { kind in
                    Text(RecordText.text("stock_correction.kind_\(kind.rawValue)")).tag(kind)
                }
            }
            .accessibilityIdentifier("e07.correct.kind")
            // The decimal pad has no minus sign.
            TextField(amountLabel, text: $draft.quantityText)
                .keyboardType(draft.kind == .adjust ? .numbersAndPunctuation : .decimalPad)
                .autocorrectionDisabled()
                .accessibilityIdentifier("e07.correct.amount")
            if draft.hasInvalidQuantity() {
                Text(RecordText.text("stock_correction.invalid"))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.red)
            }
            TextField(RecordText.text("stock_correction.reason"), text: $draft.reason, axis: .vertical)
                .accessibilityIdentifier("e07.correct.reason")
        }
        .disabled(writer.isSaving)
    }

    private var amountLabel: String {
        let unit = lot.unit == "count" ? UiText.text("stock_receiving.unit_count") : UiText.unitSymbol(lot.unit)
        return RecordText.text("stock_correction.amount", ["unit": unit])
    }

    /// The form closes only after a saved correction.
    private func save() async {
        guard let correction = draft.correction(of: lot) else { return }
        let service = service
        guard await writer.run({ try await service.correct(correction) }) else { return }
        onSaved()
        dismiss()
    }
}
