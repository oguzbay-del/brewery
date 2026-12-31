import SwiftUI

/// What a label is for (`LabelTarget.kind`). Kegs print their label in their own list (E23).
enum LabelSheetKind: String, CaseIterable, Identifiable, Sendable {
    case vessel
    case lot

    var id: String { rawValue }
}

/// One tank or stock lot of the label list.
struct LabelSheetRow: Equatable, Identifiable, Sendable {
    let id: String
    let code: String
    let name: String

    func matches(_ query: String) -> Bool {
        guard let query = query.nonEmpty else { return true }
        return code.localizedCaseInsensitiveContains(query) || name.localizedCaseInsensitiveContains(query)
    }
}

/// The rows of one kind. The view does not show them for another kind.
struct LabelSheetRows: Equatable, Sendable {
    let kind: LabelSheetKind
    let rows: [LabelSheetRow]
}

protocol LabelSheetService: Sendable {
    func canPrint() async -> Bool
    func rows(_ kind: LabelSheetKind) async throws -> [LabelSheetRow]
    /// One PDF with a new QR code for each target.
    func labels(_ kind: LabelSheetKind, ids: [String], paper: String) async throws -> Data
}

struct LiveLabelSheetService: LabelSheetService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func canPrint() async -> Bool {
        await RecordEditor.allows("container.manage", in: workspace)
    }

    func rows(_ kind: LabelSheetKind) async throws -> [LabelSheetRow] {
        switch kind {
        case .vessel:
            let tanks = try await LiveTankDetailService(api: api, workspace: workspace).tanks()
            return tanks.map { LabelSheetRow(id: $0.id, code: $0.code ?? TankDisplay.name($0), name: $0.name ?? "") }
        case .lot:
            return try await lots().map { LabelSheetRow(id: $0.id, code: $0.lotCode, name: $0.ingredientName) }
        }
    }

    private struct Lot: Decodable, Sendable {
        let id: String
        let lotCode: String
        let ingredientName: String
    }

    private func lots() async throws -> [Lot] {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        return try await RecordPages.all(Lot.self) { cursor in
            let output = try await api.client.stock_lot_list(
                .init(path: .init(workspace_id: workspaceID), query: .init(limit: 200, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    /// `label_print`. The answer is a PDF; the raw bytes come from the capture.
    func labels(_ kind: LabelSheetKind, ids: [String], paper: String) async throws -> Data {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let targets = ids.map { Components.Schemas.LabelTarget(id: $0, kind: kind.rawValue) }
        let api = api
        return try await PhoneLiveRead.capture {
            let output = try await api.client.label_print(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(paper: paper),
                    body: .json(.init(targets: targets))
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }
}

/// E44 on the iPad: QR labels for tanks and stock lots. One page has 24 labels.
struct LabelSheetView: View {
    let service: any LabelSheetService

    /// The limit of one `label_print` request.
    nonisolated static let maxLabels = 100

    @State private var kind = LabelSheetKind.vessel
    @State private var loader = RecordLoader<LabelSheetRows>()
    @State private var query = ""
    @State private var selected: Set<String> = []
    @State private var canPrint = false
    @State private var writer = RecordWriter()
    @State private var file: ExportFile?

    /// US Letter in the regions that use it, A4 in the others.
    nonisolated static func paper(region: String?) -> String {
        region == "US" || region == "CA" ? "letter" : "a4"
    }

    var body: some View {
        VStack(spacing: DemlemeMetric.space3) {
            Picker(RecordText.text("label_sheet.kind"), selection: $kind) {
                ForEach(LabelSheetKind.allCases) { kind in
                    Text(RecordText.text("label_sheet.\(kind.rawValue)")).tag(kind)
                }
            }
            .pickerStyle(.segmented)
            .disabled(writer.isSaving)
            .padding([.horizontal, .top], DemlemeMetric.space4)
            DailyLoadView(load: loader.load, retry: { Task { await load() } }, content: { content($0) })
        }
        .background(DemlemeColor.bg)
        .navigationTitle(RecordText.text("label_sheet.title"))
        .searchable(text: $query)
        // A new kind cancels the read of the old one.
        .task(id: kind) { await load() }
        .task { canPrint = await service.canPrint() }
        .onChange(of: kind) {
            selected = []
            query = ""
            discardFile()
        }
        .onDisappear { discardFile() }
        .safeAreaInset(edge: .bottom) { footer }
        .accessibilityIdentifier("screen.e44.sheet")
    }

    @ViewBuilder
    private func content(_ loaded: LabelSheetRows) -> some View {
        if loaded.kind == kind {
            list(loaded.rows)
        } else {
            StateView(kind: .loading, title: UiText.text("daily.loading"))
        }
    }

    private func list(_ rows: [LabelSheetRow]) -> some View {
        List {
            if rows.isEmpty {
                Text(RecordText.text("label_sheet.empty"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(rows.filter { $0.matches(query) }) { row in
                Button {
                    toggle(row.id)
                } label: {
                    HStack(spacing: DemlemeMetric.space3) {
                        Image(systemName: selected.contains(row.id) ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(DemlemeColor.tint)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                            Text(row.code)
                                .foregroundStyle(DemlemeColor.label)
                            if !row.name.isEmpty {
                                Text(row.name)
                                    .font(.footnote)
                                    .foregroundStyle(DemlemeColor.label2)
                            }
                        }
                        Spacer(minLength: 0)
                    }
                    .contentShape(Rectangle())
                }
                .disabled(writer.isSaving)
                .accessibilityAddTraits(selected.contains(row.id) ? .isSelected : [])
                .accessibilityIdentifier("e44.sheet.\(row.id)")
            }
        }
        .listStyle(.insetGrouped)
    }

    private var footer: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            if let failure = writer.failure {
                Callout(
                    tone: .error,
                    title: RecordText.text(
                        failure.status == 403 ? "label_sheet.no_permission" : "label_sheet.print_error"
                    )
                )
            }
            Text(RecordText.text(
                "label_sheet.selected",
                ["count": String(selected.count), "max": String(Self.maxLabels)]
            ))
            .font(.subheadline)
            Text(RecordText.text(canPrint ? "label_sheet.notice" : "label_sheet.no_permission"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
            HStack(spacing: DemlemeMetric.space3) {
                Button(RecordText.text(writer.isSaving ? "label_sheet.printing" : "label_sheet.print")) {
                    Task { await makeLabels() }
                }
                .buttonStyle(.gristoraPrimary)
                .disabled(!canMakeLabels)
                .accessibilityIdentifier("e44.sheet.print")
                if let file {
                    ShareLink(item: file.url) {
                        Label(UiText.text("keg.detail_share"), systemImage: "square.and.arrow.up")
                            .frame(minHeight: DemlemeMetric.tapMin)
                    }
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("e44.sheet.share")
                }
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(DemlemeColor.card)
    }

    private var canMakeLabels: Bool {
        canPrint && !writer.isSaving && !selected.isEmpty && selected.count <= Self.maxLabels
    }

    private func toggle(_ id: String) {
        if selected.contains(id) {
            selected.remove(id)
        } else {
            selected.insert(id)
        }
        // The file belongs to the choice before.
        discardFile()
    }

    private func load() async {
        let service = service
        let kind = kind
        await loader.run { LabelSheetRows(kind: kind, rows: try await service.rows(kind)) }
    }

    /// Each print makes new codes on the server, so it runs only on the button.
    private func makeLabels() async {
        guard canMakeLabels, case let .ready(loaded) = loader.load, loaded.kind == kind else { return }
        let service = service
        let kind = kind
        let ids = loaded.rows.map(\.id).filter { selected.contains($0) }
        let paper = Self.paper(region: Locale.current.region?.identifier)
        let name = "labels-\(kind.rawValue).pdf"
        let output = LabelFileBox()
        discardFile()
        let saved = await writer.run {
            let data = try await service.labels(kind, ids: ids, paper: paper)
            let made = try ExportFile.write(data, name: name)
            await output.set(made)
        }
        if saved { file = await output.file }
    }

    private func discardFile() {
        file?.remove()
        file = nil
    }
}

/// Carries the made file out of the write.
private actor LabelFileBox {
    private(set) var file: ExportFile?

    func set(_ file: ExportFile) {
        self.file = file
    }
}
