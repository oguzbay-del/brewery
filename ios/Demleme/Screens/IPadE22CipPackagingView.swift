import SwiftUI

struct IPadE22CipPackagingView: View {
    let service: any IPadE22CipPackagingService
    @State private var store = IPadE22CipPackagingStore()
    @State private var showsCipCreate = false
    @State private var showsPackagingRun = false

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(
                key: "ipad_e22.title",
                fallback: IPadE22CipPackagingText.text("title")
            ),
            accessibilityID: "screen.e22"
        ) {
            content
        }
        .toolbar {
            ToolbarItemGroup(placement: .primaryAction) {
                Button(IPadE22CipPackagingText.text("action_new_cip_log")) {
                    showsCipCreate = true
                }
                .accessibilityIdentifier("e22.action.new_cip_log")
                Button(IPadE22CipPackagingText.text("action_packaging_run")) {
                    showsPackagingRun = true
                }
                .accessibilityIdentifier("e22.action.packaging_run")
            }
        }
        .sheet(isPresented: $showsCipCreate) {
            IPadE22CipLogCreateSheet(service: service) {
                showsCipCreate = false
                Task { await store.load(service) }
            }
        }
        .sheet(isPresented: $showsPackagingRun) {
            IPadE22PackagingRunSheet(service: service)
        }
        .task {
            await store.load(service)
        }
    }

    @ViewBuilder
    private var content: some View {
        if store.permissionDenied {
            StateView(
                kind: .permission,
                title: IPadE22CipPackagingText.text("permission_title"),
                message: IPadE22CipPackagingText.text("permission_message")
            )
        } else {
            stateContent
        }
    }

    @ViewBuilder
    private var stateContent: some View {
        switch store.state {
        case .loading:
            StateView(
                kind: .loading,
                title: IPadE22CipPackagingText.text("loading")
            )
        case .empty:
            StateView(
                kind: .empty,
                title: IPadE22CipPackagingText.text("empty_title"),
                message: IPadE22CipPackagingText.text("empty_message"),
                actionTitle: IPadE22CipPackagingText.text("action_retry"),
                action: retry
            )
        case let .failed(requestID):
            StateView(
                kind: .error,
                title: IPadE22CipPackagingText.text("error_title"),
                message: errorMessage(requestID),
                actionTitle: IPadE22CipPackagingText.text("action_retry"),
                action: retry
            )
        case let .ready(logs):
            IPadE22CipLogList(logs: logs)
        }
    }

    private func retry() {
        Task { await store.load(service) }
    }

    private func errorMessage(_ requestID: String?) -> String {
        let base = IPadE22CipPackagingText.text("error_message")
        guard let requestID, !requestID.isEmpty else { return base }
        return "\(base) (\(requestID))"
    }
}

private struct IPadE22CipLogList: View {
    let logs: [CipLog]

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                ForEach(logs) { log in
                    IPadE22CipLogRow(log: log)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityIdentifier("e22.cip_log_list")
    }
}

private struct IPadE22CipLogRow: View {
    let log: CipLog

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            HStack(alignment: .firstTextBaseline) {
                Text(log.vesselID ?? IPadE22CipPackagingText.text("no_vessel"))
                    .font(.headline)
                Spacer()
                Text(statusText(log.status))
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
            if let result = log.result {
                Text(resultText(result))
                    .font(.subheadline)
            }
            if let notes = log.notes, !notes.isEmpty {
                Text(notes)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
        .padding(DemlemeMetric.space3)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("e22.cip_log.\(log.id)")
    }

    private func statusText(_ status: String) -> String {
        IPadE22CipPackagingText.text("status_\(status)", fallback: status)
    }

    private func resultText(_ result: String) -> String {
        switch result {
        case "pass": IPadE22CipPackagingText.text("result_pass")
        case "fail": IPadE22CipPackagingText.text("result_fail")
        default: result
        }
    }
}

private struct IPadE22CipLogCreateSheet: View {
    let service: any IPadE22CipPackagingService
    let onCreated: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var vesselID = ""
    @State private var result = ""
    @State private var notes = ""
    @State private var isSaving = false
    @State private var failureText: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField(IPadE22CipPackagingText.text("vessel_label"), text: $vesselID)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    TextField(IPadE22CipPackagingText.text("result_label"), text: $result)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    TextField(IPadE22CipPackagingText.text("notes_label"), text: $notes)
                }
                if let failureText {
                    Section {
                        Text(failureText).foregroundStyle(DemlemeColor.tint)
                    }
                }
            }
            .navigationTitle(IPadE22CipPackagingText.text("create_cip_title"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(IPadE22CipPackagingText.text("cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(IPadE22CipPackagingText.text("confirm")) {
                        Task { await save() }
                    }
                    .disabled(isSaving)
                }
            }
        }
    }

    private func save() async {
        isSaving = true
        failureText = nil
        defer { isSaving = false }
        do {
            _ = try await service.createCipLog(
                CipLogCreateRequest(
                    vesselID: vesselID.isEmpty ? nil : vesselID,
                    result: result.isEmpty ? nil : result,
                    notes: notes.isEmpty ? nil : notes
                )
            )
            onCreated()
        } catch {
            failureText = IPadE22CipPackagingText.text("error_title")
        }
    }
}

private struct IPadE22PackagingRunSheet: View {
    let service: any IPadE22CipPackagingService

    @Environment(\.dismiss) private var dismiss
    @State private var mode: Mode = .lookup
    @State private var runID = ""
    @State private var batchID = ""
    @State private var packagedVolume = ""
    @State private var packageCount = ""
    @State private var notes = ""
    @State private var run: PackagingRun?
    @State private var failureText: String?
    @State private var isWorking = false

    enum Mode: String, CaseIterable {
        case lookup
        case create
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("", selection: $mode) {
                        Text(IPadE22CipPackagingText.text("lookup_title"))
                            .tag(Mode.lookup)
                        Text(IPadE22CipPackagingText.text("create_packaging_title"))
                            .tag(Mode.create)
                    }
                    .pickerStyle(.segmented)
                }
                if mode == .lookup {
                    lookupSection
                } else {
                    createSection
                }
            }
            .navigationTitle(IPadE22CipPackagingText.text("action_packaging_run"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(IPadE22CipPackagingText.text("cancel")) { dismiss() }
                }
            }
        }
    }

    @ViewBuilder
    private var lookupSection: some View {
        Section {
            TextField(
                IPadE22CipPackagingText.text("packaging_run_id_label"),
                text: $runID
            )
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            Button(IPadE22CipPackagingText.text("lookup_button")) {
                Task { await lookup() }
            }
            .disabled(isWorking || runID.isEmpty)
        }
        if let run {
            Section(IPadE22CipPackagingText.text("packaging_run_details")) {
                LabeledContent(
                    IPadE22CipPackagingText.text("packaging_status_label"),
                    value: IPadE22CipPackagingText.text(
                        "status_\(run.status)",
                        fallback: run.status
                    )
                )
                if let volume = run.packagedVolumeL {
                    LabeledContent(
                        IPadE22CipPackagingText.text("packaged_volume_label"),
                        value: String(format: "%.2f", volume)
                    )
                }
                if let count = run.packageCount {
                    LabeledContent(
                        IPadE22CipPackagingText.text("package_count_label"),
                        value: "\(count)"
                    )
                }
            }
        }
        if let failureText {
            Section {
                Text(failureText).foregroundStyle(DemlemeColor.tint)
            }
        }
    }

    @ViewBuilder
    private var createSection: some View {
        Section {
            TextField(
                IPadE22CipPackagingText.text("batch_id_label"),
                text: $batchID
            )
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            TextField(
                IPadE22CipPackagingText.text("packaged_volume_label"),
                text: $packagedVolume
            )
            .keyboardType(.decimalPad)
            TextField(
                IPadE22CipPackagingText.text("package_count_label"),
                text: $packageCount
            )
            .keyboardType(.numberPad)
            TextField(
                IPadE22CipPackagingText.text("notes_label"),
                text: $notes
            )
        }
        Section {
            Button(IPadE22CipPackagingText.text("confirm")) {
                Task { await create() }
            }
            .disabled(isWorking || batchID.isEmpty)
        }
        if let failureText {
            Section {
                Text(failureText).foregroundStyle(DemlemeColor.tint)
            }
        }
    }

    private func lookup() async {
        isWorking = true
        failureText = nil
        run = nil
        defer { isWorking = false }
        do {
            run = try await service.getPackagingRun(id: runID)
        } catch {
            failureText = IPadE22CipPackagingText.text("error_title")
        }
    }

    private func create() async {
        isWorking = true
        failureText = nil
        defer { isWorking = false }
        do {
            let created = try await service.createPackagingRun(
                PackagingRunCreateRequest(
                    batchID: batchID,
                    packagedVolumeL: Double(packagedVolume),
                    packageCount: Int(packageCount),
                    notes: notes.isEmpty ? nil : notes
                )
            )
            run = created
            runID = created.id
            mode = .lookup
        } catch {
            failureText = IPadE22CipPackagingText.text("error_title")
        }
    }
}
