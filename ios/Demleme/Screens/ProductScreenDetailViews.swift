import SwiftUI

struct LabelInformationScreen: View {
    let key: ProductScreenKey
    let service: any ScanResolveService

    @State private var store = ProductScreenStore<ScanTarget>()
    @State private var code = ""

    var body: some View {
        Form {
            Section {
                LabeledContent(LabelInformationCopy.text("label.code")) {
                    TextField(LabelInformationCopy.text("label.code"), text: $code)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .onSubmit { Task { await resolve() } }
                }
            }
            Section {
                Button(LabelInformationCopy.text("label.resolve")) {
                    Task { await resolve() }
                }
                .buttonStyle(.gristoraPrimary)
                .disabled(trimmedCode.isEmpty || store.phase == .loading)
            }
            phaseContent
        }
        .navigationTitle(ProductScreenCopy.title(key))
        .accessibilityIdentifier("screen.e44")
    }

    private var trimmedCode: String {
        code.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func resolve() async {
        let code = trimmedCode
        guard !code.isEmpty else { return }
        await store.run { try await service.resolve(code: code) }
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .idle:
            Callout(
                tone: .info,
                title: LabelInformationCopy.text("label.target_only_title"),
                message: LabelInformationCopy.text("label.target_only_message")
            )
        case .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(target):
            targetSection(target)
        case .signInRequired, .permissionDenied, .notFound, .unavailable, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await resolve() }
            }
        }
    }

    @ViewBuilder
    private func targetSection(_ target: ScanTarget) -> some View {
        Section(LabelInformationCopy.text("label.target")) {
            LabeledContent(LabelInformationCopy.text("label.target_kind"), value: target.kind)
            LabeledContent(LabelInformationCopy.text("label.target_code"), value: target.code)
            if let name = target.name {
                LabeledContent(LabelInformationCopy.text("label.target_name"), value: name)
            }
            if let stage = target.stage {
                LabeledContent(LabelInformationCopy.text("label.target_stage"), value: stage)
            }
        }
        .accessibilityIdentifier("screen.e44.ready")
    }
}
