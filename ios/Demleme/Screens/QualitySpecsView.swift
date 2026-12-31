import SwiftUI

/// The button of the target ranges in the toolbar of E21, for a role with `release.approve`. It also
/// shows on a batch without limits or results: there the first range starts the control.
struct QualitySpecsEntry: ViewModifier {
    let batchID: String
    let service: (any QualitySpecsService)?
    /// Runs when the sheet closes after a change: the results have new limits.
    let onChanged: () -> Void

    @State private var canManage = false
    @State private var isOpen = false
    @State private var hasChanged = false

    func body(content: Content) -> some View {
        content
            .toolbar {
                if canManage {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            isOpen = true
                        } label: {
                            Label(QualitySpecText.text("title"), systemImage: "slider.horizontal.3")
                        }
                        .accessibilityIdentifier("e21.specs.open")
                    }
                }
            }
            .task { canManage = await service?.canManage() ?? false }
            .sheet(isPresented: $isOpen, onDismiss: closed) {
                if let service {
                    QualitySpecsSheet(batchID: batchID, service: service, hasChanged: $hasChanged)
                }
            }
    }

    private func closed() {
        guard hasChanged else { return }
        hasChanged = false
        onChanged()
    }
}

/// The range that the form changes. `range` is `nil` for a new one.
private struct QualitySpecFormTarget: Identifiable {
    let id = UUID()
    let range: QualityTargetRange?
    let freeParameters: [String]
}

/// A deletion that waits for its reason.
private struct PendingSpecDelete: Equatable {
    let range: QualityTargetRange
    let batches: [String]
}

/// The target ranges of the recipe of a batch: list, add, change and delete.
struct QualitySpecsSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Binding private var hasChanged: Bool
    @State private var store: QualitySpecsStore
    @State private var formTarget: QualitySpecFormTarget?
    @State private var pendingDelete: PendingSpecDelete?
    @State private var reason = ""

    init(batchID: String, service: any QualitySpecsService, hasChanged: Binding<Bool>) {
        _store = State(initialValue: QualitySpecsStore(batchID: batchID, service: service))
        _hasChanged = hasChanged
    }

    var body: some View {
        NavigationStack {
            DailyLoadView(load: store.load, retry: { Task { await store.read() } }, content: { list($0) })
                .navigationTitle(QualitySpecText.text("title"))
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(UiText.text("equipment.close")) { dismiss() }
                            .accessibilityIdentifier("e21.specs.close")
                    }
                }
        }
        .task { await store.read() }
        .onChange(of: store.hasChanged) { _, changed in hasChanged = changed }
        .sheet(item: $formTarget) { target in
            QualitySpecFormView(store: store, range: target.range, freeParameters: target.freeParameters)
        }
        .accessibilityIdentifier("e21.specs")
    }

    private func list(_ list: QualitySpecList) -> some View {
        Form {
            // An open form shows the notice itself.
            if let notice = store.notice, formTarget == nil {
                Callout(tone: .error, title: QualitySpecText.notice(notice))
                    .accessibilityIdentifier("e21.specs.notice")
            }
            if let pendingDelete {
                reasonSection(pendingDelete)
            }
            Section {
                if list.ranges.isEmpty {
                    Text(QualitySpecText.text("empty"))
                        .foregroundStyle(DemlemeColor.label2)
                }
                ForEach(list.ranges) { range in
                    QualitySpecRow(
                        range: range,
                        canManage: !store.isRefused,
                        onEdit: { open(range, in: list) },
                        onDelete: { delete(range, reason: nil) }
                    )
                }
            }
            if !store.isRefused, !list.freeParameters.isEmpty {
                Section {
                    Button {
                        open(nil, in: list)
                    } label: {
                        Label(QualitySpecText.text("add_title"), systemImage: "plus")
                    }
                    .accessibilityIdentifier("e21.specs.add")
                }
            }
        }
        .disabled(store.isSaving)
    }

    private func reasonSection(_ pending: PendingSpecDelete) -> some View {
        Section {
            LabeledContent(
                QualitySpecText.parameter(pending.range.parameter),
                value: QualitySpecText.limits(pending.range)
            )
            QualitySpecReasonField(batches: pending.batches, reason: $reason)
            Button(QualitySpecText.text("reason_save"), role: .destructive) {
                delete(pending.range, reason: reason)
            }
            .disabled(reason.nonEmpty == nil)
            .accessibilityIdentifier("e21.specs.reason.save")
            Button(QualitySpecText.text("cancel")) { pendingDelete = nil }
        } header: {
            Text(QualitySpecText.text("reason_title"))
        }
    }

    private func open(_ range: QualityTargetRange?, in list: QualitySpecList) {
        store.clearNotice()
        pendingDelete = nil
        formTarget = QualitySpecFormTarget(range: range, freeParameters: list.freeParameters)
    }

    private func delete(_ range: QualityTargetRange, reason text: String?) {
        Task {
            switch await store.delete(range, reason: text) {
            case let .needsReason(batches):
                if pendingDelete?.range != range { reason = "" }
                pendingDelete = PendingSpecDelete(range: range, batches: batches)
            case .saved, .closed:
                pendingDelete = nil
            case .failed:
                break
            }
        }
    }
}

/// One target range with its actions.
private struct QualitySpecRow: View {
    let range: QualityTargetRange
    let canManage: Bool
    let onEdit: () -> Void
    let onDelete: () -> Void

    @State private var confirmsDelete = false

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            LabeledContent(QualitySpecText.parameter(range.parameter), value: QualitySpecText.limits(range))
            if let notes = range.notes?.nonEmpty {
                Text(notes)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
            }
            if canManage {
                HStack(spacing: DemlemeMetric.space4) {
                    Button(QualitySpecText.text("edit"), action: onEdit)
                        .accessibilityLabel(named("edit"))
                        .accessibilityIdentifier("e21.specs.edit.\(range.parameter)")
                    deleteButton
                }
                // Without it, a tap on the row does both actions.
                .buttonStyle(.borderless)
            }
        }
    }

    private var deleteButton: some View {
        Button(QualitySpecText.text("delete"), role: .destructive) { confirmsDelete = true }
            .accessibilityLabel(named("delete"))
            .accessibilityIdentifier("e21.specs.delete.\(range.parameter)")
            .confirmationDialog(
                QualitySpecText.text("delete_title"),
                isPresented: $confirmsDelete,
                titleVisibility: .visible
            ) {
                Button(QualitySpecText.text("delete"), role: .destructive, action: onDelete)
                Button(QualitySpecText.text("cancel"), role: .cancel) {}
            } message: {
                Text(QualitySpecText.text("delete_description"))
            }
    }

    private func named(_ key: String) -> String {
        "\(QualitySpecText.text(key)): \(QualitySpecText.parameter(range.parameter))"
    }
}

/// Asks why a range changes while a batch has a result outside it.
struct QualitySpecReasonField: View {
    let batches: [String]
    @Binding var reason: String

    var body: some View {
        Text(QualitySpecText.text("reason_hint", ["batches": batches.joined(separator: ", ")]))
            .font(.subheadline)
        TextField(QualitySpecText.text("reason"), text: $reason, axis: .vertical)
            .accessibilityIdentifier("e21.specs.reason")
    }
}
