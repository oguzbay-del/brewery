import SwiftUI

/// "Adjust to target" (plan › Tarif editörü › Hedefle ayarlama, `pane-ed`). The server proposes
/// the amounts (`recipe_version_adjust`); the user saves them in the draft. No calculation here.
struct TargetAdjustSheet: View {
    let store: RecipeEditorStore

    @Environment(\.dismiss) private var dismiss
    @State private var target = RecipeAdjustTarget.og
    @State private var valueText = ""
    @State private var preview: RecipeAdjustment?
    @State private var notice: Notice?
    @State private var isBusy = false

    private struct Notice {
        let tone: CalloutTone
        let key: String
    }

    var body: some View {
        NavigationStack {
            Form {
                inputSection
                if let notice {
                    Callout(tone: notice.tone, title: TargetAdjustText.text(notice.key))
                        .accessibilityIdentifier("recipe_adjust.notice")
                }
                if let preview {
                    resultSection(preview)
                    if preview.canSave {
                        amountsSection(preview)
                    }
                }
            }
            .navigationTitle(TargetAdjustText.text("title"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(RecipeEditorText.text("done")) { dismiss() }
                }
            }
            .onChange(of: target) { _, _ in
                valueText = ""
                reset()
            }
            .onChange(of: valueText) { _, _ in reset() }
        }
        .accessibilityIdentifier("recipe_adjust.sheet")
    }

    private var inputSection: some View {
        Section {
            Picker(TargetAdjustText.text("target"), selection: $target) {
                ForEach(RecipeAdjustTarget.allCases, id: \.self) { kind in
                    Text(TargetAdjustText.text("target_\(kind.rawValue)")).tag(kind)
                }
            }
            .pickerStyle(.segmented)
            TextField(TargetAdjustText.text("value_\(target.rawValue)"), text: $valueText)
                .keyboardType(.decimalPad)
                .accessibilityIdentifier("recipe_adjust.value")
            if store.hasChanges {
                Text(TargetAdjustText.text("save_first"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            Button(TargetAdjustText.text("preview")) { Task { await loadPreview() } }
                .disabled(isBusy || !store.canAdjust || targetValue == nil)
                .accessibilityIdentifier("recipe_adjust.preview")
        }
    }

    private func resultSection(_ result: RecipeAdjustment) -> some View {
        Section {
            Text(TargetAdjustText.text("status_\(result.status)"))
                .font(.headline)
            if result.canSave, !result.reached {
                Text(TargetAdjustText.text("not_reached"))
            }
            if let min = result.colorMinSRM, let max = result.colorMaxSRM {
                LabeledContent(
                    TargetAdjustText.text("range"),
                    value: "\(UiText.number(min)) – \(UiText.number(max)) SRM"
                )
            }
            ForEach(result.figures) { figure in
                LabeledContent(RecipeEditorText.catalog(figure.labelKey), value: figure.text())
            }
        }
    }

    private func amountsSection(_ result: RecipeAdjustment) -> some View {
        let proposed = result.applied(to: store.lines)
        return Section(TargetAdjustText.text("amounts")) {
            ForEach([RecipeLineSection.fermentables, .hops]) { section in
                ForEach(proposed[section] ?? []) { line in
                    LabeledContent(RecipeEditorText.lineName(line)) {
                        Text(change(from: store.lines(in: section), to: line))
                            .monospacedDigit()
                    }
                }
            }
            Button(TargetAdjustText.text("save")) { Task { await save(result) } }
                .disabled(isBusy || !store.canAdjust)
                .accessibilityIdentifier("recipe_adjust.save")
        }
    }

    private func change(from current: [RecipeLine], to line: RecipeLine) -> String {
        let old = current.first { $0.id == line.id }?.amount
        return "\(amountText(old)) → \(amountText(line.amount))"
    }

    private func amountText(_ amount: Double?) -> String {
        amount.map { "\(UiText.number($0))\u{00a0}kg" } ?? "—"
    }

    /// "1.050" is a gravity also where the point groups thousands.
    private var targetValue: Double? {
        target == .og ? DailyInput.number(valueText) : RecipeNumberInput.parse(valueText)
    }

    private func reset() {
        preview = nil
        notice = nil
    }

    private func loadPreview() async {
        guard let value = targetValue else { return }
        let asked = (target, valueText)
        reset()
        isBusy = true
        defer { isBusy = false }
        do {
            let result = try await store.previewAdjustment(target: asked.0, value: value)
            // The input can change while the server calculates.
            if asked == (target, valueText) { preview = result }
        } catch {
            notice = Notice(tone: .error, key: Self.previewErrorKey(error))
        }
    }

    private func save(_ result: RecipeAdjustment) async {
        isBusy = true
        defer { isBusy = false }
        switch await store.saveAdjustment(result) {
        case .saved:
            preview = nil
            notice = Notice(tone: .success, key: "saved")
        case .conflict:
            preview = nil
            notice = Notice(tone: .warning, key: "conflict")
        case .failed:
            notice = Notice(tone: .error, key: "save_error")
        }
    }

    static func previewErrorKey(_ error: any Error) -> String {
        switch APIError.unwrap(error)?.status {
        case 422: "value_range"
        case 403, 404: "forbidden"
        default: "preview_error"
        }
    }
}

/// Text of the target adjustment sheet, keys `recipe_editor.adjust_<key>` with TR and EN
/// fallbacks (same pattern as `RecipeEditorText`; the texts match the web panel).
enum TargetAdjustText {
    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("recipe_editor.adjust_\(key)", locale: locale, fallback: table[key] ?? key)
    }

    static let english: [String: String] = [
        "title": "Adjust to target",
        "target": "Target",
        "target_og": "OG",
        "target_ibu": "IBU",
        "target_color": "Colour",
        "value_og": "Target OG (SG)",
        "value_ibu": "Target IBU",
        "value_color": "Target colour (SRM)",
        "preview": "Preview adjustment",
        "save_first": "Save or discard your changes before an adjustment.",
        "value_range": "The value is outside the allowed range.",
        "preview_error": "The adjustment could not be calculated. Try again.",
        "forbidden": "You do not have access to this recipe.",
        "status_adjusted": "Proposed amounts are ready",
        "status_unchanged": "No change is necessary",
        "status_out_of_range": "This colour cannot be reached",
        "status_not_applicable": "Colour adjustment does not apply to this recipe type",
        "status_failed": "The IBU cannot be adjusted: the recipe has no bittering hop",
        "not_reached": "The target is not reached exactly; the nearest result shows.",
        "range": "Reachable range",
        "amounts": "Proposed amounts",
        "save": "Save to draft",
        "saved": "The amounts are saved in the draft.",
        "conflict": "The draft changed in the meantime. Preview again.",
        "save_error": "The amounts could not be saved. Try again.",
    ]

    static let turkish: [String: String] = [
        "title": "Hedefle ayarla",
        "target": "Hedef",
        "target_og": "OG",
        "target_ibu": "IBU",
        "target_color": "Renk",
        "value_og": "Hedef OG (SG)",
        "value_ibu": "Hedef IBU",
        "value_color": "Hedef renk (SRM)",
        "preview": "Ayarı önizle",
        "save_first": "Ayarlamadan önce değişiklikleri kaydet veya at.",
        "value_range": "Değer izin verilen aralığın dışında.",
        "preview_error": "Ayar hesaplanamadı. Tekrar dene.",
        "forbidden": "Bu tarifi görme yetkin yok.",
        "status_adjusted": "Önerilen miktarlar hazır",
        "status_unchanged": "Değişiklik gerekmiyor",
        "status_out_of_range": "Bu renge ulaşılamıyor",
        "status_not_applicable": "Renk ayarı bu tarif türünde yapılmaz",
        "status_failed": "IBU ayarlanamadı: tarifte acılık veren hop yok",
        "not_reached": "Hedefe tam ulaşılamadı; en yakın sonuç gösteriliyor.",
        "range": "Ulaşılabilir aralık",
        "amounts": "Önerilen miktarlar",
        "save": "Taslağa kaydet",
        "saved": "Miktarlar taslağa kaydedildi.",
        "conflict": "Taslak bu arada değişti. Önizlemeyi tekrar yap.",
        "save_error": "Kaydedilemedi. Tekrar dene.",
    ]
}
