import SwiftUI

struct KegScanSheet: View {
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
                    Text(UiText.text("keg.scan_unavailable"))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityIdentifier("keg.scan.unavailable")
                }
                TextField(UiText.text("keg.scan_placeholder"), text: $code)
                    .textFieldStyle(.roundedBorder)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.go)
                    .onSubmit { onResolve(code) }
                    .accessibilityIdentifier("keg.scan.field")
                Button(UiText.text("keg.scan_resolve")) { onResolve(code) }
                    .buttonStyle(.gristoraPrimary)
                    .disabled(code.isEmpty)
                    .accessibilityIdentifier("keg.scan.resolve")
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            .frame(maxWidth: .infinity, alignment: .center)
            .navigationTitle(UiText.text("keg.scan_title"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("keg.scan_cancel")) { dismiss() }
                }
            }
        }
    }
}

struct KegCreateSheet: View {
    let store: IPadE23ContainerStore
    @Environment(\.dismiss) private var dismiss
    // NOTE: No package type picker exists yet, so the package type ID is typed in.
    @State private var packageTypeID = ""
    @State private var serials = ""
    @State private var prefix = ""
    @State private var count = ""

    private var request: KegCreateRequest {
        let list = serials.split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        return KegCreateRequest(
            packageTypeID: packageTypeID.trimmingCharacters(in: .whitespacesAndNewlines),
            serialNumbers: list,
            prefix: prefix.isEmpty ? nil : prefix,
            count: Int(count)
        )
    }

    private var canSubmit: Bool {
        let value = request
        let hasSerials = !value.serialNumbers.isEmpty
        let hasRange = value.prefix != nil && value.count != nil
        return UUID(uuidString: value.packageTypeID) != nil && (hasSerials || hasRange)
            && !store.isBusy
    }

    var body: some View {
        NavigationStack {
            Form {
                TextField(UiText.text("keg.create_package_type"), text: $packageTypeID)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("keg.create.package_type")
                TextField(UiText.text("keg.create_serials"), text: $serials)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("keg.create.serials")
                TextField(UiText.text("keg.create_prefix"), text: $prefix)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("keg.create.prefix")
                TextField(UiText.text("keg.create_count"), text: $count)
                    .keyboardType(.numberPad)
                    .accessibilityIdentifier("keg.create.count")
                if let failure = store.actionError {
                    Text(kegActionMessage(failure))
                        .foregroundStyle(DemlemeColor.red)
                }
            }
            .navigationTitle(UiText.text("keg.create_title"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("keg.scan_cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(UiText.text("keg.create_submit")) {
                        Task {
                            if await store.create(request) {
                                dismiss()
                            }
                        }
                    }
                    .disabled(!canSubmit)
                }
            }
        }
        .newRetryDraft("container_create")
    }
}

func kegActionMessage(_ failure: KegActionFailure) -> String {
    switch failure {
    case .signInRequired:
        return UiText.text("keg.action_sign_in")
    case .permissionDenied:
        return UiText.text("keg.action_permission")
    case let .failed(requestID):
        if let requestID {
            return UiText.text("keg.action_failed") + " " + requestID
        }
        return UiText.text("keg.action_failed")
    }
}
