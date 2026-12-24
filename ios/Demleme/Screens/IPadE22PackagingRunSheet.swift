import SwiftUI

struct IPadE22PackagingRunSheet: View {
    let service: any IPadE22CipPackagingService

    @Environment(\.dismiss) private var dismiss
    @State private var mode: Mode = .lookup
    @State private var runID = ""
    @State private var batchID = ""
    @State private var packageTypeID = ""
    @State private var plannedVolume = ""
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
                if let failureText {
                    Section {
                        Text(failureText).foregroundStyle(DemlemeColor.tint)
                    }
                }
            }
            .navigationTitle(IPadE22CipPackagingText.text("action_packaging_run"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(IPadE22CipPackagingText.text("cancel")) { dismiss() }
                }
            }
        }
        .newRetryDraft("packagingrun_create")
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
            IPadE22PackagingRunDetails(run: run)
        }
    }

    @ViewBuilder
    private var createSection: some View {
        Section {
            TextField(IPadE22CipPackagingText.text("batch_id_label"), text: $batchID)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            TextField(
                IPadE22CipPackagingText.text("package_type_id_label"),
                text: $packageTypeID
            )
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            TextField(
                IPadE22CipPackagingText.text("planned_volume_label"),
                text: $plannedVolume
            )
            .keyboardType(.decimalPad)
        }
        Section {
            Button(IPadE22CipPackagingText.text("confirm")) {
                Task { await create() }
            }
            .disabled(isWorking || batchID.isEmpty || packageTypeID.isEmpty)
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
        guard let volume = DailyInput.amount(plannedVolume) else {
            failureText = DailyInput.invalidMessage(IPadE22CipPackagingText.text("planned_volume_label"))
            return
        }
        do {
            let created = try await service.createPackagingRun(
                PackagingRunCreateRequest(
                    batchID: batchID,
                    packageTypeID: packageTypeID,
                    plannedVolume: volume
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

private struct IPadE22PackagingRunDetails: View {
    let run: PackagingRun

    var body: some View {
        Section(IPadE22CipPackagingText.text("packaging_run_details")) {
            LabeledContent(
                IPadE22CipPackagingText.text("planned_volume_label"),
                value: String(format: "%.2f", run.plannedVolume)
            )
            LabeledContent(
                IPadE22CipPackagingText.text("filled_count_label"),
                value: "\(run.filledCount)"
            )
            LabeledContent(
                IPadE22CipPackagingText.text("filled_volume_label"),
                value: String(format: "%.2f", run.filledVolume)
            )
            LabeledContent(
                IPadE22CipPackagingText.text("loss_volume_label"),
                value: String(format: "%.2f", run.lossVolume)
            )
            LabeledContent(
                IPadE22CipPackagingText.text("container_count_label"),
                value: "\(run.containerIDs.count)"
            )
            LabeledContent(
                IPadE22CipPackagingText.text("created_at_label"),
                value: run.createdAt
            )
        }
    }
}
