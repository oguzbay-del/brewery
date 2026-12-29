import SwiftUI

/// Screen E17: one ingredient (concept panel `pane-ing`, iPad, Home mode).
///
/// The screen shows the server answer. It sends only the new name. The server
/// validates the name. The screen does not calculate a value.
struct IPadE17IngredientDetailView: View {
    private let recordID: String

    @State private var store: IPadE17IngredientDetailStore
    @State private var draftName = ""
    @FocusState private var isNameFocused: Bool

    @MainActor
    init(recordID: String, service: any IPadE17IngredientDetailService) {
        self.recordID = recordID
        _store = State(initialValue: IPadE17IngredientDetailStore(service: service))
    }

    var body: some View {
        Group {
            switch store.phase {
            case .idle, .loading:
                StateView(kind: .loading, title: IPadE17Text.loading)
            case .empty:
                StateView(
                    kind: .empty,
                    title: IPadE17Text.emptyTitle,
                    message: IPadE17Text.emptyMessage,
                    actionTitle: IPadE17Text.reloadAction,
                    action: { reload() }
                )
            case .permission(let failure):
                StateView(kind: .permission, title: title(for: failure))
            case .failed(let failure):
                StateView(
                    kind: .error,
                    title: title(for: failure),
                    message: message(for: failure),
                    actionTitle: IPadE17Text.retryAction,
                    action: { reload() }
                )
            case .loaded(let ingredient):
                detail(ingredient)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(DemlemeColor.bg)
        .task(id: recordID) {
            await store.load(id: recordID)
        }
    }
}

// MARK: - Content

private extension IPadE17IngredientDetailView {
    func detail(_ ingredient: IPadE17Ingredient) -> some View {
        let measures = ingredient.fields.filter(\.isMeasure)
        let values = ingredient.fields.filter { !$0.isMeasure }
        return ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                header(ingredient)
                if !measures.isEmpty {
                    measureGrid(measures)
                }
                valueList(values)
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: 720, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .onChange(of: ingredient.name, initial: true) { _, newName in
            draftName = newName
        }
    }

    func header(_ ingredient: IPadE17Ingredient) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            if !ingredient.name.isEmpty {
                Text(ingredient.name)
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
            }
            if let subtitle = ingredient.subtitle {
                Text(subtitle)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            nameEditor
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    var nameEditor: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(IPadE17Text.fieldLabel("name"))
                .font(.footnote.weight(.semibold))
                .foregroundStyle(DemlemeColor.tint)
                .fixedSize(horizontal: false, vertical: true)
            TextField(IPadE17Text.fieldLabel("name"), text: $draftName)
                .textFieldStyle(.roundedBorder)
                .font(.body)
                .focused($isNameFocused)
                .submitLabel(.done)
                .onSubmit { save() }
                .disabled(store.isSaving)
                .accessibilityLabel(IPadE17Text.fieldLabel("name"))
            HStack(spacing: DemlemeMetric.space3) {
                Button(action: save) {
                    Text(IPadE17Text.saveAction)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(!canSave)
                if store.isSaving {
                    ProgressView(UiText.text("daily.loading"))
                        .controlSize(.small)
                        .accessibilityLabel(IPadE17Text.saving)
                }
                Spacer(minLength: 0)
            }
            if store.saveFailure != nil {
                Label(IPadE17Text.saveFailed, systemImage: "exclamationmark.triangle.fill")
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    func measureGrid(_ fields: [IPadE17IngredientField]) -> some View {
        LazyVGrid(
            columns: [
                GridItem(.adaptive(minimum: 180), spacing: DemlemeMetric.space3, alignment: .top)
            ],
            alignment: .leading,
            spacing: DemlemeMetric.space3
        ) {
            ForEach(fields) { field in
                SummaryCard(
                    title: field.label,
                    value: field.value,
                    unit: field.unit ?? ""
                )
            }
        }
    }

    @ViewBuilder
    func valueList(_ fields: [IPadE17IngredientField]) -> some View {
        if !fields.isEmpty {
            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                Text(IPadE17Text.detailsSection)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(DemlemeColor.tint)
                    .fixedSize(horizontal: false, vertical: true)
                VStack(spacing: 0) {
                    ForEach(fields) { field in
                        valueRow(field)
                        if field.id != fields.last?.id {
                            Divider()
                        }
                    }
                }
                .background(
                    DemlemeColor.card,
                    in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous)
                )
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    func valueRow(_ field: IPadE17IngredientField) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space3) {
                fieldLabelText(field)
                Spacer(minLength: DemlemeMetric.space2)
                fieldValueText(field)
                    .multilineTextAlignment(.trailing)
            }
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                fieldLabelText(field)
                fieldValueText(field)
            }
        }
        .padding(DemlemeMetric.space3)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    func fieldLabelText(_ field: IPadE17IngredientField) -> some View {
        Text(field.label)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(DemlemeColor.label2)
            .fixedSize(horizontal: false, vertical: true)
    }

    func fieldValueText(_ field: IPadE17IngredientField) -> some View {
        Text(field.value)
            .font(.body)
            .foregroundStyle(DemlemeColor.label)
            .fixedSize(horizontal: false, vertical: true)
    }
}

// MARK: - Actions

private extension IPadE17IngredientDetailView {
    var canSave: Bool {
        guard !store.isSaving else { return false }
        let name = draftName.trimmingCharacters(in: .whitespacesAndNewlines)
        return !name.isEmpty && name != loadedName
    }

    var loadedName: String {
        if case let .loaded(ingredient) = store.phase {
            return ingredient.name
        }
        return ""
    }

    func save() {
        guard canSave else { return }
        isNameFocused = false
        let name = draftName
        Task {
            await store.save(name: name)
        }
    }

    func reload() {
        Task {
            await store.reload(id: recordID)
        }
    }
}

// MARK: - Failure text

private extension IPadE17IngredientDetailView {
    func title(for failure: IPadScreenFailure) -> String {
        switch failure {
        case .signInRequired:
            return IPadE17Text.stateSignInRequired
        case .forbidden:
            return IPadE17Text.stateForbidden
        case .noWorkspace:
            return IPadE17Text.stateNoWorkspace
        case .unavailable:
            return IPadE17Text.stateUnavailable
        case .request:
            return IPadE17Text.stateRequestFailed
        }
    }

    func message(for failure: IPadScreenFailure) -> String? {
        switch failure {
        case .request, .unavailable:
            return IPadE17Text.retryMessage
        case .signInRequired, .forbidden, .noWorkspace:
            return nil
        }
    }
}

// MARK: - Screen text

/// Screen text for E17. Every key has a fallback, so the screen shows no raw key
/// when the catalog does not have the key yet. The binding of the keys is task #849.
extension IPadE17Text {
    static var loading: String {
        text("state.loading", tr: "Yükleniyor", fallback: "Loading")
    }

    static var emptyTitle: String {
        text("state.empty", tr: "Malzeme yok", fallback: "No ingredient")
    }

    static var emptyMessage: String {
        text(
            "state.empty.ingredient",
            tr: "Sunucu bu malzeme için değer döndürmedi.",
            fallback: "The server returned no value for this ingredient."
        )
    }

    static var reloadAction: String {
        text("action.reload", tr: "Yenile", fallback: "Reload")
    }

    static var retryAction: String {
        text("action.retry", tr: "Yeniden dene", fallback: "Try again")
    }

    static var retryMessage: String {
        text("state.retry", tr: "Bağlantıyı denetle ve yeniden dene.", fallback: "Check the connection and try again.")
    }

    static var saveAction: String {
        text("action.save", tr: "Kaydet", fallback: "Save")
    }

    static var saving: String {
        text("state.saving", tr: "Kaydediliyor", fallback: "Saving")
    }

    static var saveFailed: String {
        text(
            "state.save_failed",
            tr: "Sunucu değişikliği kaydetmedi. Yeniden dene.",
            fallback: "The server did not save the change. Try again."
        )
    }

    static var detailsSection: String {
        text("section.details", tr: "Ayrıntılar", fallback: "Details")
    }

    static var stateSignInRequired: String {
        text("state.sign_in_required", tr: "Yeniden oturum aç", fallback: "Sign in again")
    }

    static var stateForbidden: String {
        text("state.forbidden", tr: "İzin yok", fallback: "No permission")
    }

    static var stateNoWorkspace: String {
        text("state.no_workspace", tr: "Çalışma alanı yok", fallback: "No workspace")
    }

    static var stateUnavailable: String {
        text("state.unavailable", tr: "Sunucuya ulaşılamıyor", fallback: "The server is not available")
    }

    static var stateRequestFailed: String {
        text("state.request_failed", tr: "İstek tamamlanamadı", fallback: "The request failed")
    }
}
