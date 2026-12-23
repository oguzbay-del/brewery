import SwiftUI

/// E50 on the iPhone: finds a lot by its code with `stock_lot_list`, then reads
/// `lot_trace_get`. The values are the server values. The loader does no calculation.
struct LivePhoneE50Loader: Sendable {
    let api: APIClient
    let workspace: WorkspaceResolver
    let locale: KatalogLocale

    init(api: APIClient, workspace: WorkspaceResolver? = nil, locale: KatalogLocale = .device) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.locale = locale
    }

    /// `nil` when no lot has this code. A lot id is also accepted.
    func load(lotCode: String) async throws -> PhoneLotTracePresentation? {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw PhoneDeliveryServiceError.noWorkspace
        }
        let code = lotCode.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let lotID = try await lotID(code: code, workspaceID: workspaceID) else { return nil }
        let output = try await api.client.lot_trace_get(
            .init(path: .init(workspace_id: workspaceID, lot_id: lotID))
        )
        guard case let .ok(ok) = output else { throw PhoneDeliveryServiceError.unreadableResponse }
        let trace = try ok.body.json
        var rows: [PhoneLotTraceRow] = []
        for batch in trace.batches {
            let amount = "\(UiText.number(batch.quantity, locale: locale)) \(trace.lot.unit)"
            let day = batch.consumed_at.formatted(date: .abbreviated, time: .omitted)
            let title = await batchTitle(id: batch.batch_id, workspaceID: workspaceID)
            rows.append(PhoneLotTraceRow(id: batch.batch_id, title: title, detail: "\(amount) · \(day)"))
        }
        return PhoneLotTracePresentation(
            title: UiText.text("lot_traceability.title", locale: locale),
            lotFields: fields(trace.lot),
            batchesTitle: locale == .tr ? "Partiler" : "Batches",
            batches: rows,
            emptyMessage: locale == .tr ? "Bu lotu kullanan parti yok." : "No batch used this lot."
        )
    }

    private func lotID(code: String, workspaceID: String) async throws -> String? {
        if UUID(uuidString: code) != nil { return code }
        var query = Operations.stock_lot_list.Input.Query()
        query.q = code
        query.limit = 200
        let output = try await api.client.stock_lot_list(
            .init(path: .init(workspace_id: workspaceID), query: query)
        )
        guard case let .ok(ok) = output else { throw PhoneDeliveryServiceError.unreadableResponse }
        // `q` also matches names and suppliers, so only an equal lot code counts.
        return try ok.body.json.items.first { $0.lot_code.caseInsensitiveCompare(code) == .orderedSame }?.id
    }

    /// The code and name of the batch. A batch that the user cannot read keeps a short id.
    private func batchTitle(id: String, workspaceID: String) async -> String {
        let fallback = "\(locale == .tr ? "Parti" : "Batch") \(id.prefix(8))"
        guard let output = try? await api.client.batch_get(.init(path: .init(workspace_id: workspaceID, id: id))),
              case let .ok(ok) = output,
              let batch = try? ok.body.json
        else { return fallback }
        return "\(batch.code) · \(batch.name)"
    }

    private func fields(_ lot: Components.Schemas.StockLot) -> [PhoneCompactField] {
        let turkish = locale == .tr
        var fields = [
            PhoneCompactField(
                id: "lot", label: UiText.text("lot_traceability.lot", locale: locale), value: lot.lot_code
            ),
            PhoneCompactField(
                id: "ingredient", label: turkish ? "Malzeme" : "Ingredient", value: lot.ingredient_name
            ),
            PhoneCompactField(
                id: "quantity",
                label: turkish ? "Miktar" : "Quantity",
                value: "\(UiText.number(lot.quantity, locale: locale)) \(lot.unit)"
            ),
        ]
        if let supplier = lot.supplier, !supplier.isEmpty {
            fields.append(
                PhoneCompactField(id: "supplier", label: turkish ? "Tedarikçi" : "Supplier", value: supplier)
            )
        }
        if let expires = lot.expires_on {
            fields.append(
                PhoneCompactField(id: "expires", label: turkish ? "Son tüketim" : "Best before", value: expires)
            )
        }
        return fields
    }
}

/// The E50 screen: a lot code field and the read-only trace of that lot.
struct PhoneE50Screen: View {
    let loader: LivePhoneE50Loader

    private enum Phase: Equatable {
        case idle
        case loading
        case notFound
        case failed
        case ready(PhoneLotTracePresentation)
    }

    @State private var code = ""
    @State private var phase = Phase.idle

    var body: some View {
        VStack(spacing: DemlemeMetric.space3) {
            HStack(spacing: DemlemeMetric.space2) {
                TextField(UiText.text("lot_traceability.lot"), text: $code)
                    .textFieldStyle(.roundedBorder)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                    .frame(minHeight: 44)
                    .submitLabel(.search)
                    .onSubmit { Task { await load() } }
                    .accessibilityIdentifier("phone.e50.code")
                Button(KatalogLocale.device == .tr ? "Ara" : "Search") {
                    Task { await load() }
                }
                .buttonStyle(.gristoraSecondary)
                .disabled(trimmed.isEmpty || phase == .loading)
                .accessibilityIdentifier("phone.e50.search")
            }
            .padding(.horizontal, DemlemeMetric.space4)
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .navigationTitle(UiText.text("lot_traceability.title"))
    }

    private var trimmed: String {
        code.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    @ViewBuilder
    private var content: some View {
        switch phase {
        case .idle:
            Color.clear
        case .loading:
            ProgressView(UiText.text("lot_traceability.loading"))
        case .notFound:
            PhoneStateView(
                content: PhoneStateContent(
                    kind: .empty,
                    title: KatalogLocale.device == .tr ? "Bu kodda lot yok" : "No lot has this code"
                ),
                action: nil
            )
        case .failed:
            PhoneStateView(
                content: PhoneStateContent(
                    kind: .error,
                    title: UiText.text("lot_traceability.error"),
                    actionTitle: UiText.text("lot_traceability.retry")
                ),
                action: { Task { await load() } }
            )
        case let .ready(presentation):
            PhoneLotTraceView(presentation: presentation)
        }
    }

    private func load() async {
        guard !trimmed.isEmpty, phase != .loading else { return }
        phase = .loading
        do {
            if let presentation = try await loader.load(lotCode: trimmed) {
                phase = .ready(presentation)
            } else {
                phase = .notFound
            }
        } catch {
            phase = .failed
        }
    }
}
