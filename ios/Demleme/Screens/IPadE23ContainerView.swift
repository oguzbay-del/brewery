import SwiftUI

struct IPadE23ContainerView: View {
    @State private var store: IPadE23ContainerStore
    @State private var detailTarget: KegTarget?
    @State private var pendingScannedCode: String?
    @State private var scanPresented = false
    @State private var createPresented = false
    @State private var scanMissing = false

    init(store: IPadE23ContainerStore) {
        _store = State(initialValue: store)
    }

    init(api: APIClient) {
        _store = State(initialValue: IPadE23ContainerStore(service: LiveKegService(api: api)))
    }

    var body: some View {
        content
            .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: .infinity, alignment: .center)
            .background(DemlemeColor.bg)
            .navigationTitle(UiText.text("keg.title"))
            .accessibilityIdentifier("screen.e23")
            .task { await store.load() }
            .sheet(item: $detailTarget) { target in
                KegDetailSheet(kegID: target.id, store: store)
            }
            .sheet(isPresented: $scanPresented, onDismiss: openPendingScan) {
                KegScanSheet { code in
                    pendingScannedCode = code
                    scanPresented = false
                }
            }
            .sheet(isPresented: $createPresented) {
                KegCreateSheet(store: store)
            }
    }

    @ViewBuilder
    private var content: some View {
        switch store.access {
        case .signInRequired:
            StateView(
                kind: .permission,
                title: UiText.text("keg.sign_in_title"),
                message: UiText.text("keg.sign_in_message"),
                actionTitle: UiText.text("keg.retry"),
                action: { Task { await store.load() } }
            )
        case .permissionDenied:
            StateView(
                kind: .permission,
                title: UiText.text("keg.permission_title"),
                message: UiText.text("keg.permission_message")
            )
        case .allowed:
            listContent
        }
    }

    @ViewBuilder
    private var listContent: some View {
        switch store.state {
        case .loading:
            StateView(kind: .loading, title: UiText.text("keg.loading"))
        case .empty:
            StateView(
                kind: .empty,
                title: UiText.text("keg.empty_title"),
                message: UiText.text("keg.empty_message")
            )
        case let .failed(requestID):
            StateView(
                kind: .error,
                title: UiText.text("keg.error_title"),
                message: kegFailureMessage(requestID),
                actionTitle: UiText.text("keg.retry"),
                action: { Task { await store.load() } }
            )
        case let .ready(kegs):
            kegList(kegs)
        }
    }

    private func kegList(_ kegs: [KegContainer]) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            HStack(spacing: DemlemeMetric.space2) {
                Spacer()
                Button(UiText.text("keg.scan_open")) {
                    scanMissing = false
                    scanPresented = true
                }
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("keg.scan.open")
                Button(UiText.text("keg.create_open")) { createPresented = true }
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("keg.create.open")
            }
            if scanMissing {
                Text(UiText.text("keg.scan_unavailable"))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.red)
                    .accessibilityIdentifier("keg.scan.missing")
            }
            LazyVStack(spacing: DemlemeMetric.space2) {
                ForEach(kegs) { keg in
                    Button {
                        detailTarget = KegTarget(id: keg.id)
                    } label: {
                        KegRow(keg: keg)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("keg.row." + keg.id)
                }
            }
        }
    }

    private func openPendingScan() {
        guard let code = pendingScannedCode else {
            return
        }
        pendingScannedCode = nil
        Task {
            if let id = await store.resolve(code: code) {
                scanMissing = false
                detailTarget = KegTarget(id: id)
            } else {
                scanMissing = true
            }
        }
    }
}

private struct KegTarget: Identifiable, Hashable {
    let id: String
}

private struct KegRow: View {
    let keg: KegContainer

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(keg.packageTypeName)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label)
                Text(keg.serialNumber)
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
            Spacer()
            Text(UiText.text("keg.status_" + keg.status))
                .font(.caption.weight(.semibold))
                .foregroundStyle(DemlemeColor.label2)
            Text("\(keg.volumeL.formatted()) \(UiText.text("keg.unit_liter"))")
                .font(.caption)
                .foregroundStyle(DemlemeColor.label2)
        }
        .padding(DemlemeMetric.space3)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
    }
}

private struct KegDetailSheet: View {
    let kegID: String
    let store: IPadE23ContainerStore
    @Environment(\.dismiss) private var dismiss
    // NOTE: No picker exists for packaging run lines or stock lots yet, so their IDs are typed in.
    @State private var lineID = ""
    @State private var lotID = ""
    @State private var retireNote = ""
    @State private var confirmRetire = false

    var body: some View {
        NavigationStack {
            ScrollView {
                content
                    .padding(DemlemeMetric.space4)
                    .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
                    .frame(maxWidth: .infinity, alignment: .center)
            }
            .background(DemlemeColor.bg)
            .navigationTitle(UiText.text("keg.detail_title"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("keg.detail_close")) { dismiss() }
                }
            }
            .task(id: kegID) { await store.loadDetail(id: kegID) }
            .onDisappear { store.discardLabel() }
            .confirmationDialog(
                UiText.text("keg.detail_retire_confirm"),
                isPresented: $confirmRetire,
                titleVisibility: .visible
            ) {
                Button(UiText.text("keg.detail_retire"), role: .destructive) {
                    Task {
                        await store.retire(id: kegID, note: retireNote.isEmpty ? nil : retireNote)
                    }
                }
                Button(UiText.text("keg.scan_cancel"), role: .cancel) {}
            }
        }
        .newRetryDraft("container_fill")
    }

    @ViewBuilder
    private var content: some View {
        switch store.access {
        case .signInRequired:
            StateView(
                kind: .permission,
                title: UiText.text("keg.sign_in_title"),
                message: UiText.text("keg.sign_in_message")
            )
        case .permissionDenied:
            StateView(
                kind: .permission,
                title: UiText.text("keg.permission_title"),
                message: UiText.text("keg.permission_message")
            )
        case .allowed:
            detailContent
        }
    }

    @ViewBuilder
    private var detailContent: some View {
        switch store.detailState {
        case .loading:
            StateView(kind: .loading, title: UiText.text("keg.loading"))
        case .empty:
            StateView(
                kind: .empty,
                title: UiText.text("keg.empty_title"),
                message: UiText.text("keg.empty_message")
            )
        case let .failed(requestID):
            StateView(
                kind: .error,
                title: UiText.text("keg.error_title"),
                message: kegFailureMessage(requestID),
                actionTitle: UiText.text("keg.retry"),
                action: { Task { await store.loadDetail(id: kegID) } }
            )
        case let .ready(detail):
            detailBody(detail)
        }
    }

    private func detailBody(_ detail: KegDetail) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            containerRows(detail.container)
            eventRows(detail.events)
            Divider()
            fillSection
            actionsSection
            actionMessage
        }
    }

    @ViewBuilder
    private func containerRows(_ keg: KegContainer) -> some View {
        KegDetailRow(label: UiText.text("keg.detail_serial"), value: keg.serialNumber)
        KegDetailRow(
            label: UiText.text("keg.detail_status"),
            value: UiText.text("keg.status_" + keg.status)
        )
        KegDetailRow(label: UiText.text("keg.detail_package_type"), value: keg.packageTypeName)
        KegDetailRow(
            label: UiText.text("keg.detail_volume"),
            value: "\(keg.volumeL.formatted()) \(UiText.text("keg.unit_liter"))"
        )
        if let line = keg.lastFillLineID {
            KegDetailRow(label: UiText.text("keg.detail_last_line"), value: line)
        }
        if let lot = keg.lastLotID {
            KegDetailRow(label: UiText.text("keg.detail_last_lot"), value: lot)
        }
        if let note = keg.outNote {
            KegDetailRow(label: UiText.text("keg.detail_out_note"), value: note)
        }
    }

    @ViewBuilder
    private func eventRows(_ events: [KegEvent]) -> some View {
        Text(UiText.text("keg.detail_events"))
            .font(.headline)
            .foregroundStyle(DemlemeColor.label)
        if events.isEmpty {
            Text(UiText.text("keg.detail_events_empty"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
        }
        ForEach(events) { event in
            KegDetailRow(
                label: event.occurredAt,
                value: UiText.text("keg.event_" + event.eventType)
                    + (event.note.map { " " + $0 } ?? "")
            )
        }
    }

    private var fillSection: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(UiText.text("keg.detail_fill"))
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
            TextField(UiText.text("keg.detail_fill_line"), text: $lineID)
                .textFieldStyle(.roundedBorder)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .accessibilityIdentifier("keg.detail.fill.line")
            TextField(UiText.text("keg.detail_fill_lot"), text: $lotID)
                .textFieldStyle(.roundedBorder)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .accessibilityIdentifier("keg.detail.fill.lot")
            Button(UiText.text("keg.detail_fill_submit")) {
                Task {
                    await store.fill(
                        .init(
                            packagingRunLineID: lineID.trimmingCharacters(in: .whitespaces),
                            containerIDs: [kegID],
                            lotID: lotID.isEmpty ? nil : lotID.trimmingCharacters(in: .whitespaces)
                        )
                    )
                }
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(UUID(uuidString: lineID) == nil || store.isBusy)
            .accessibilityIdentifier("keg.detail.fill.submit")
        }
    }

    private var actionsSection: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            TextField(UiText.text("keg.detail_retire_note"), text: $retireNote)
                .textFieldStyle(.roundedBorder)
                .accessibilityIdentifier("keg.detail.retire.note")
            HStack(spacing: DemlemeMetric.space2) {
                Button(UiText.text("keg.detail_retire")) { confirmRetire = true }
                    .buttonStyle(.gristoraSecondary)
                    .disabled(store.isBusy)
                    .accessibilityIdentifier("keg.detail.retire")
                Button(UiText.text("keg.detail_print")) {
                    Task { await store.printLabel(id: kegID) }
                }
                .buttonStyle(.gristoraSecondary)
                .disabled(store.isBusy)
                .accessibilityIdentifier("keg.detail.print")
            }
            if let label = store.lastLabel {
                Text(printDoneText(label))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.green)
                    .accessibilityIdentifier("keg.detail.print.done")
            }
            if let file = store.labelFile {
                ShareLink(item: file.url) {
                    Label(UiText.text("keg.detail_share"), systemImage: "square.and.arrow.up")
                        .frame(minHeight: 44)
                }
                .buttonStyle(.gristoraPrimary)
                .accessibilityIdentifier("keg.detail.share")
            }
        }
    }

    private func printDoneText(_ label: KegLabel) -> String {
        let kilobytes = label.pdf.count / 1024 + 1
        return "\(UiText.text("keg.detail_print_done")) \(kilobytes) \(UiText.text("keg.detail_print_size"))"
    }

    @ViewBuilder
    private var actionMessage: some View {
        if let failure = store.actionError {
            Text(kegActionMessage(failure))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.red)
                .accessibilityIdentifier("keg.action.error")
        }
    }
}

private struct KegDetailRow: View {
    let label: String
    let value: String

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space3) {
            Text(label)
                .foregroundStyle(DemlemeColor.label2)
            Spacer()
            Text(value)
                .monospacedDigit()
                .foregroundStyle(DemlemeColor.label)
                .multilineTextAlignment(.trailing)
        }
        .font(.subheadline)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private func kegFailureMessage(_ requestID: String?) -> String {
    if let requestID {
        return UiText.text("keg.error_message") + " " + requestID
    }
    return UiText.text("keg.error_message")
}
