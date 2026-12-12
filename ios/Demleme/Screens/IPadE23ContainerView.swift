import SwiftUI

struct IPadE23ContainerView: View {
    @State private var store: IPadE23ContainerStore
    @State private var detailTarget: KegTarget?
    @State private var pendingScannedCode: String?
    @State private var scanPresented = false
    @State private var createPresented = false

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
                title: UiText.text("keg.sign_in.title"),
                message: UiText.text("keg.sign_in.message"),
                actionTitle: UiText.text("keg.retry"),
                action: { Task { await store.load() } }
            )
        case .permissionDenied:
            StateView(
                kind: .permission,
                title: UiText.text("keg.permission.title"),
                message: UiText.text("keg.permission.message")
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
                title: UiText.text("keg.empty.title"),
                message: UiText.text("keg.empty.message")
            )
        case let .failed(requestID):
            StateView(
                kind: .error,
                title: UiText.text("keg.error.title"),
                message: kegFailureMessage(requestID),
                actionTitle: UiText.text("keg.retry"),
                action: { Task { await store.load() } }
            )
        case let .ready(kegs):
            kegList(kegs)
        }
    }

    private func kegList(_ kegs: [KegSummary]) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            HStack(spacing: DemlemeMetric.space2) {
                Spacer()
                Button(UiText.text("keg.scan.open")) { scanPresented = true }
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("keg.scan.open")
                Button(UiText.text("keg.create.open")) { createPresented = true }
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("keg.create.open")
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
        detailTarget = KegTarget(id: code)
    }
}

private struct KegTarget: Identifiable, Hashable {
    let id: String
}

private struct KegRow: View {
    let keg: KegSummary

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(keg.name)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label)
                Text(keg.code)
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
            Spacer()
            Text(UiText.text("keg.status." + keg.status))
                .font(.caption.weight(.semibold))
                .foregroundStyle(DemlemeColor.label2)
            if let capacity = keg.capacityL {
                Text("\(capacity.formatted()) \(UiText.text("keg.unit.liter"))")
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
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
    @State private var batchID = ""
    @State private var volume = ""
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
            .navigationTitle(UiText.text("keg.detail.title"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("keg.detail.close")) { dismiss() }
                }
            }
            .task(id: kegID) { await store.loadDetail(id: kegID) }
            .confirmationDialog(
                UiText.text("keg.detail.retire.confirm"),
                isPresented: $confirmRetire,
                titleVisibility: .visible
            ) {
                Button(UiText.text("keg.detail.retire"), role: .destructive) {
                    Task { await store.retire(id: kegID) }
                }
                Button(UiText.text("keg.scan.cancel"), role: .cancel) {}
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        switch store.access {
        case .signInRequired:
            StateView(
                kind: .permission,
                title: UiText.text("keg.sign_in.title"),
                message: UiText.text("keg.sign_in.message")
            )
        case .permissionDenied:
            StateView(
                kind: .permission,
                title: UiText.text("keg.permission.title"),
                message: UiText.text("keg.permission.message")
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
                title: UiText.text("keg.empty.title"),
                message: UiText.text("keg.empty.message")
            )
        case let .failed(requestID):
            StateView(
                kind: .error,
                title: UiText.text("keg.error.title"),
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
            KegDetailRow(label: UiText.text("keg.detail.code"), value: detail.code)
            KegDetailRow(
                label: UiText.text("keg.detail.status"),
                value: UiText.text("keg.status." + detail.status)
            )
            if let capacity = detail.capacityL {
                KegDetailRow(
                    label: UiText.text("keg.detail.capacity"),
                    value: "\(capacity.formatted()) \(UiText.text("keg.unit.liter"))"
                )
            }
            if let current = detail.currentVolumeL {
                KegDetailRow(
                    label: UiText.text("keg.detail.volume"),
                    value: "\(current.formatted()) \(UiText.text("keg.unit.liter"))"
                )
            }
            if let batch = detail.batchCode ?? detail.batchID {
                KegDetailRow(label: UiText.text("keg.detail.batch"), value: batch)
            }
            if let filled = detail.filledAt {
                KegDetailRow(label: UiText.text("keg.detail.filled"), value: filled)
            }
            if let retired = detail.retiredAt {
                KegDetailRow(label: UiText.text("keg.detail.retired"), value: retired)
            }
            Divider()
            fillSection
            actionsSection
            actionMessage
        }
    }

    private var fillSection: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(UiText.text("keg.detail.fill"))
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
            TextField(UiText.text("keg.detail.fill.batch"), text: $batchID)
                .textFieldStyle(.roundedBorder)
                .accessibilityIdentifier("keg.detail.fill.batch")
            TextField(UiText.text("keg.detail.fill.volume"), text: $volume)
                .textFieldStyle(.roundedBorder)
                .keyboardType(.decimalPad)
                .accessibilityIdentifier("keg.detail.fill.volume")
            Button(UiText.text("keg.detail.fill.submit")) {
                Task {
                    await store.fill(
                        id: kegID,
                        batchID: batchID,
                        volumeL: Double(volume),
                        note: nil
                    )
                }
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(batchID.isEmpty || store.isBusy)
            .accessibilityIdentifier("keg.detail.fill.submit")
        }
    }

    private var actionsSection: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            HStack(spacing: DemlemeMetric.space2) {
                Button(UiText.text("keg.detail.retire")) { confirmRetire = true }
                    .buttonStyle(.gristoraSecondary)
                    .disabled(store.isBusy)
                    .accessibilityIdentifier("keg.detail.retire")
                Button(UiText.text("keg.detail.print")) {
                    Task { await store.printLabel(id: kegID) }
                }
                .buttonStyle(.gristoraSecondary)
                .disabled(store.isBusy)
                .accessibilityIdentifier("keg.detail.print")
            }
            if let label = store.lastLabel {
                Text("\(UiText.text("keg.detail.print.done")) \(label.code)")
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.green)
                    .accessibilityIdentifier("keg.detail.print.done")
            }
        }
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

private struct KegScanSheet: View {
    let onResolve: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var code = ""

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                if DataScannerView.isAvailable {
                    DataScannerView { scanned in
                        onResolve(scanned)
                    }
                    .frame(height: 280)
                    .clipShape(
                        RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
                    )
                    .accessibilityIdentifier("keg.scan.view")
                } else {
                    Text(UiText.text("keg.scan.unavailable"))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityIdentifier("keg.scan.unavailable")
                }
                TextField(UiText.text("keg.scan.placeholder"), text: $code)
                    .textFieldStyle(.roundedBorder)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.go)
                    .onSubmit { onResolve(code) }
                    .accessibilityIdentifier("keg.scan.field")
                Button(UiText.text("keg.scan.resolve")) { onResolve(code) }
                    .buttonStyle(.gristoraPrimary)
                    .disabled(code.isEmpty)
                    .accessibilityIdentifier("keg.scan.resolve")
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            .frame(maxWidth: .infinity, alignment: .center)
            .navigationTitle(UiText.text("keg.scan.title"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("keg.scan.cancel")) { dismiss() }
                }
            }
        }
    }
}

private struct KegCreateSheet: View {
    let store: IPadE23ContainerStore
    @Environment(\.dismiss) private var dismiss
    @State private var code = ""
    @State private var name = ""
    @State private var capacity = ""

    var body: some View {
        NavigationStack {
            Form {
                TextField(UiText.text("keg.create.code"), text: $code)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                TextField(UiText.text("keg.create.name"), text: $name)
                TextField(UiText.text("keg.create.capacity"), text: $capacity)
                    .keyboardType(.decimalPad)
                if let failure = store.actionError {
                    Text(kegActionMessage(failure))
                        .foregroundStyle(DemlemeColor.red)
                }
            }
            .navigationTitle(UiText.text("keg.create.title"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("keg.scan.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(UiText.text("keg.create.submit")) {
                        Task {
                            let created = await store.create(
                                code: code,
                                name: name,
                                capacityL: Double(capacity)
                            )
                            if created {
                                dismiss()
                            }
                        }
                    }
                    .disabled(name.isEmpty || store.isBusy)
                }
            }
        }
    }
}

private func kegFailureMessage(_ requestID: String?) -> String {
    if let requestID {
        return UiText.text("keg.error.message") + " " + requestID
    }
    return UiText.text("keg.error.message")
}

private func kegActionMessage(_ failure: KegActionFailure) -> String {
    switch failure {
    case .signInRequired:
        return UiText.text("keg.action.sign_in")
    case .permissionDenied:
        return UiText.text("keg.action.permission")
    case let .failed(requestID):
        if let requestID {
            return UiText.text("keg.action.failed") + " " + requestID
        }
        return UiText.text("keg.action.failed")
    }
}
