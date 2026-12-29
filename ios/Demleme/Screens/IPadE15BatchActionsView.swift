import SwiftUI

/// Text of the E15 batch actions. The catalog has no key for them yet, so each key
/// `ipad.e15.<key>` has the table below as the fallback.
enum E15ActionText {
    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("ipad.e15.\(key)", locale: locale, fallback: table[key] ?? key)
    }

    /// The stage name of the catalog. An unknown stage shows as the server sent it.
    static func stage(_ stage: String) -> String {
        UiText.text("production_board.batch_stage_\(stage)", fallback: stage)
    }

    static func notice(_ notice: IPadE15Notice) -> String {
        switch notice {
        case .conflict: text("notice.conflict")
        case .stale: text("notice.stale")
        case .forbidden: text("notice.forbidden")
        case .failed: text("notice.failed")
        }
    }

    static let turkish: [String: String] = [
        "next_stage": "Sonraki aşama",
        "cancel_batch": "Partiyi iptal et",
        "cancel_confirm": "Parti iptal edilsin mi? Bu işlem geri alınamaz.",
        "keep_batch": "Vazgeç",
        "deduct": "Stoktan düş",
        "movements": "Stok hareketleri",
        "no_movements": "Stok hareketi yazılmadı.",
        "skipped": "Atlanan satırlar",
        "negative": "Eksiye düşen stok",
        "skip.no_ingredient": "Satırda malzeme yok",
        "skip.no_lot": "Lot yok",
        "skip.unit_mismatch": "Birim uyuşmuyor",
        "skip.already_deducted": "Daha önce düşüldü",
        "tasting_note": "Tadım notu",
        "tasting_save": "Tadım notunu kaydet",
        "tasting_too_long": "Tadım notu en çok 4000 karakter olabilir.",
        "notice.conflict": "Partinin durumu bu işleme izin vermiyor. Parti yeniden yüklendi.",
        "notice.stale": "Parti değişti. Parti yeniden yüklendi; tekrar deneyin.",
        "notice.forbidden": "Bu işlem için yetkiniz yok.",
        "notice.failed": "İşlem yapılamadı. Tekrar deneyin."
    ]

    static let english: [String: String] = [
        "next_stage": "Next stage",
        "cancel_batch": "Cancel batch",
        "cancel_confirm": "Cancel this batch? You cannot undo this.",
        "keep_batch": "Keep the batch",
        "deduct": "Deduct from stock",
        "movements": "Stock movements",
        "no_movements": "No stock movement was written.",
        "skipped": "Skipped lines",
        "negative": "Stock below zero",
        "skip.no_ingredient": "The line has no ingredient",
        "skip.no_lot": "No lot",
        "skip.unit_mismatch": "The units do not match",
        "skip.already_deducted": "Already deducted",
        "tasting_note": "Tasting note",
        "tasting_save": "Save tasting note",
        "tasting_too_long": "A tasting note can have at most 4000 characters.",
        "notice.conflict": "The batch state does not allow this. The batch was loaded again.",
        "notice.stale": "The batch changed. It was loaded again; try again.",
        "notice.forbidden": "You do not have permission for this.",
        "notice.failed": "The action failed. Try again."
    ]
}

/// The stage, stock and tasting note actions under the batch summary. The server checks each one.
struct IPadE15BatchActionsView: View {
    let store: IPadE15BatchSummaryStore
    let summary: IPadE15BatchSummary
    @State private var note = ""
    @State private var confirmsCancel = false

    /// `TASTING_NOTE_MAX` of the server (`sunucu/crates/api/src/batches.rs`).
    private static let noteMax = 4000

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            if let notice = store.notice {
                secondary(E15ActionText.notice(notice))
                    .accessibilityIdentifier("e15.notice")
            }
            if let stage = summary.stage, summary.version != nil {
                stageActions(stage)
                if store.isStockOn, stage != "cancelled" {
                    stockActions
                }
                tastingNote
            }
        }
    }

    private func stageActions(_ stage: String) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            heading(E15ActionText.stage(stage))
            if let next = IPadE15Stage.next(after: stage) {
                button("\(E15ActionText.text("next_stage")): \(E15ActionText.stage(next))", isMain: true) {
                    await store.move(to: next)
                }
                .accessibilityIdentifier("e15.next_stage")
            }
            if IPadE15Stage.canCancel(stage) {
                Button(role: .destructive) {
                    confirmsCancel = true
                } label: {
                    // The system destructive red is below 4.5:1 on `bg`.
                    Text(E15ActionText.text("cancel_batch"))
                        .foregroundStyle(store.isSaving ? DemlemeColor.label2 : DemlemeColor.red)
                }
                .frame(minHeight: DemlemeMetric.tapMin)
                .disabled(store.isSaving)
                .accessibilityIdentifier("e15.cancel")
                .confirmationDialog(
                    E15ActionText.text("cancel_confirm"),
                    isPresented: $confirmsCancel,
                    titleVisibility: .visible
                ) {
                    Button(E15ActionText.text("cancel_batch"), role: .destructive) {
                        Task { await store.move(to: "cancelled") }
                    }
                    Button(E15ActionText.text("keep_batch"), role: .cancel) {}
                }
            }
        }
    }

    private var stockActions: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            button(E15ActionText.text("deduct")) { await store.deductStock() }
                .accessibilityIdentifier("e15.deduct")
            if let deduction = store.deduction {
                deductionView(deduction)
            }
        }
    }

    private func deductionView(_ deduction: IPadE15Deduction) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            heading(E15ActionText.text("movements"))
            if deduction.movements.isEmpty {
                secondary(E15ActionText.text("no_movements"))
            }
            ForEach(deduction.movements, id: \.id) { movement in
                secondary("Lot \(movement.lotID.suffix(8)): \(UiText.number(movement.quantity))")
            }
            if !deduction.skipped.isEmpty {
                heading(E15ActionText.text("skipped"))
                ForEach(Array(deduction.skipped.enumerated()), id: \.offset) { _, line in
                    secondary("\(E15ActionText.text("skip.\(line.reason)")): \(UiText.number(line.amount))")
                }
            }
            if !deduction.warnings.isEmpty {
                heading(E15ActionText.text("negative"))
                ForEach(Array(deduction.warnings.enumerated()), id: \.offset) { _, warning in
                    secondary("\(warning.ingredientName): \(UiText.number(warning.quantity))")
                }
            }
        }
    }

    private var tastingNote: some View {
        let isTooLong = note.unicodeScalars.count > Self.noteMax
        return VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            heading(E15ActionText.text("tasting_note"))
            TextField(E15ActionText.text("tasting_note"), text: $note, axis: .vertical)
                .lineLimit(3...10)
                .textFieldStyle(.roundedBorder)
                .accessibilityIdentifier("e15.tasting_note")
            if isTooLong {
                secondary(E15ActionText.text("tasting_too_long"))
            }
            button(E15ActionText.text("tasting_save")) { await store.saveTastingNote(note) }
                .disabled(isTooLong)
                .accessibilityIdentifier("e15.tasting_save")
        }
        .onChange(of: summary.tastingNote, initial: true) { _, saved in
            note = saved ?? ""
        }
    }

    private func button(
        _ title: String,
        isMain: Bool = false,
        action: @escaping @MainActor () async -> Void
    ) -> some View {
        Button {
            Task { await action() }
        } label: {
            Text(title)
                .fixedSize(horizontal: false, vertical: true)
        }
        .modifier(MainActionStyle(isMain: isMain))
        .disabled(store.isSaving)
    }

    private func heading(_ text: String) -> some View {
        Text(text)
            .font(.headline)
            .foregroundStyle(DemlemeColor.label)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
    }

    private func secondary(_ text: String) -> some View {
        Text(text)
            .font(.footnote)
            .foregroundStyle(DemlemeColor.label2)
            .fixedSize(horizontal: false, vertical: true)
    }
}
