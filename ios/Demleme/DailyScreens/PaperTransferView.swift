import SwiftUI

/// E05 (`pane-pp`): the iPad copies the paper sheet into the steps of a batch. The iPhone closes
/// a step and scans the sheet (plan › iPhone kapsamı).
struct PaperTransferView: View {
    let allowsTransfer: Bool

    @State private var store: PaperTransferStore
    @State private var scan: BrewSheetScanStore
    @State private var showsCamera = false
    @State private var showsSheet = false

    private let sheetService: LiveBrewSheetService

    init(live: AppLive, batchID: String, allowsTransfer: Bool) {
        self.allowsTransfer = allowsTransfer
        sheetService = LiveBrewSheetService(api: live.api, workspace: live.workspace)
        let service = LivePaperTransferService(api: live.api, workspace: live.workspace)
        _store = State(initialValue: PaperTransferStore(service: service, batchID: batchID))
        let scanService = LiveBrewSheetScanService(api: live.api, workspace: live.workspace)
        _scan = State(initialValue: BrewSheetScanStore(service: scanService, batchID: batchID))
    }

    var body: some View {
        DailyLoadView(load: store.load, retry: { Task { await store.reload() } }, content: { list($0) })
            .navigationTitle(UiText.text("paper_transfer.title"))
            .toolbar {
                // The sheet is printed from the iPad and the web (plan › Demleme günü).
                if allowsTransfer {
                    ToolbarItem(placement: .topBarTrailing) { sheetButton }
                }
            }
            .sheet(isPresented: $showsSheet) {
                NavigationStack {
                    BrewSheetView(service: sheetService, batchID: store.batchID)
                }
            }
            .task { await store.reload() }
            .fullScreenCover(isPresented: $showsCamera) {
                DocumentCameraView { pages in
                    showsCamera = false
                    Task { await scan.save(pages) }
                }
                .ignoresSafeArea()
            }
            .accessibilityIdentifier("e05.screen")
    }

    private func list(_ steps: [BrewDayStep]) -> some View {
        List {
            scanSection
            if let notice = store.notice {
                Callout(tone: .error, title: notice.message)
            }
            if store.needsReason {
                TextField(UiText.text("paper_transfer.reason"), text: Bindable(store).reason, axis: .vertical)
                    .accessibilityIdentifier("e05.reason")
            }
            if steps.isEmpty {
                Text(UiText.text("paper_transfer.empty"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(steps) { step in
                if allowsTransfer {
                    transferRow(step)
                } else {
                    shortRow(step)
                }
            }
        }
        .listStyle(.insetGrouped)
    }

    private var sheetButton: some View {
        Button {
            showsSheet = true
        } label: {
            Label(UiText.text("brew_sheet.open"), systemImage: "printer")
        }
        .accessibilityIdentifier("e05.sheet.open")
    }

    private var scanSection: some View {
        Section {
            if DocumentCameraView.isAvailable {
                Button {
                    showsCamera = true
                } label: {
                    Label(UiText.text("daily.scan_button"), systemImage: "doc.text.viewfinder")
                }
                .disabled(scan.phase == .uploading)
                .accessibilityIdentifier("e05.scan")
            } else {
                Text(UiText.text("daily.scan_unavailable"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            switch scan.phase {
            case .idle: EmptyView()
            case .uploading: ProgressView(UiText.text("daily.scan_uploading"))
            case .saved: Callout(tone: .info, title: UiText.text("daily.scan_saved"))
            case .failed: Callout(tone: .error, title: UiText.text("daily.scan_failed"))
            }
        }
    }

    private func header(_ step: BrewDayStep) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(step.name)
                .font(.headline)
            Text(BrewDayText.status(step))
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
            if let planned = step.plannedStartAt {
                Text("\(UiText.text("paper_transfer.planned")) \(PhoneLiveRead.dateTime(planned))")
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
    }

    private func shortRow(_ step: BrewDayStep) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            header(step)
            if step.isOpen {
                Button(UiText.text("daily.paper_complete")) {
                    Task { await store.complete(step) }
                }
                .buttonStyle(.gristoraSecondary)
                .disabled(store.isSaving)
                .accessibilityIdentifier("e05.complete.\(step.id)")
            }
        }
    }

    @ViewBuilder
    private func transferRow(_ step: BrewDayStep) -> some View {
        if let edit = binding(step) {
            Section {
                header(step)
                timeRow("paper_transfer.started", isSet: edit.hasStart, date: edit.start)
                timeRow("paper_transfer.ended", isSet: edit.hasEnd, date: edit.end)
                Picker(UiText.text("paper_transfer.status"), selection: edit.status) {
                    ForEach([BrewDayStepStatus.pending, .running, .done, .skipped], id: \.self) { status in
                        Text(UiText.text("paper_transfer.status_\(status.rawValue)")).tag(status)
                    }
                }
                Button(UiText.text("paper_transfer.save")) {
                    Task { await store.save(step) }
                }
                .disabled(store.isSaving)
                .accessibilityIdentifier("e05.save.\(step.id)")
            }
        }
    }

    @ViewBuilder
    private func timeRow(_ titleKey: String, isSet: Binding<Bool>, date: Binding<Date>) -> some View {
        Toggle(UiText.text(titleKey), isOn: isSet)
        if isSet.wrappedValue {
            DatePicker(UiText.text(titleKey), selection: date)
                .labelsHidden()
        }
    }

    private func binding(_ step: BrewDayStep) -> Binding<PaperStepEdit>? {
        guard let edit = store.edits[step.id] else { return nil }
        return Binding(
            get: { store.edits[step.id] ?? edit },
            set: { store.edits[step.id] = $0 }
        )
    }
}

/// The iPad E05 pane: choose the batch of the paper sheet.
struct PaperBatchPickerView: View {
    let live: AppLive

    @State private var load: DailyLoad<[PaperBatch]> = .loading

    init(live: AppLive) {
        self.live = live
    }

    struct PaperBatch: Identifiable, Equatable, Sendable {
        let id: String
        let title: String
    }

    var body: some View {
        NavigationStack {
            DailyLoadView(load: load, retry: { Task { await reload() } }, content: { list($0) })
                .task { await reload() }
        }
    }

    private func list(_ batches: [PaperBatch]) -> some View {
        List {
            if batches.isEmpty {
                Text(UiText.text("daily.batches_empty"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(batches) { batch in
                NavigationLink(batch.title) {
                    PaperTransferView(live: live, batchID: batch.id, allowsTransfer: true)
                }
                .accessibilityIdentifier("e05.batch.\(batch.id)")
            }
        }
    }

    private func reload() async {
        load = .loading
        do {
            load = .ready(try await Self.batches(api: live.api, workspace: live.workspace))
        } catch is CancellationError {
            return
        } catch {
            load = .failure(error)
        }
    }

    static func batches(api: APIClient, workspace: WorkspaceResolver) async throws -> [PaperBatch] {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let data = try await PhoneLiveRead.capture {
            var query = Operations.batch_list.Input.Query()
            query.limit = 50
            let output = try await api.client.batch_list(.init(path: .init(workspace_id: workspaceID), query: query))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try PhoneLiveRead.items(data).compactMap { item in
            guard let id = item["id"] as? String else { return nil }
            let parts = [item["code"] as? String, item["name"] as? String].compactMap(\.self)
            return PaperBatch(id: id, title: parts.joined(separator: " · "))
        }
    }
}
