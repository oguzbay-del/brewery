import SwiftUI

struct LabelInformationScreen: View {
    let key: ProductScreenKey
    let service: any ScanResolveService

    @State private var store = ProductScreenStore<ScanTarget>()
    @State private var code = ""

    var body: some View {
        Form {
            Section {
                LabeledContent(ProductScreenCopy.text("label.code")) {
                    TextField(ProductScreenCopy.text("label.code"), text: $code)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .onSubmit { Task { await resolve() } }
                }
            }
            Section {
                Button(ProductScreenCopy.text("label.resolve")) {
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
                title: ProductScreenCopy.text("label.target_only_title"),
                message: ProductScreenCopy.text("label.target_only_message")
            )
        case .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(target):
            targetSection(target)
        case .signInRequired, .permissionDenied, .notFound, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await resolve() }
            }
        }
    }

    @ViewBuilder
    private func targetSection(_ target: ScanTarget) -> some View {
        Section(ProductScreenCopy.text("label.target")) {
            LabeledContent(ProductScreenCopy.text("label.target_kind"), value: target.kind)
            LabeledContent(ProductScreenCopy.text("label.target_code"), value: target.code)
            if let name = target.name {
                LabeledContent(ProductScreenCopy.text("label.target_name"), value: name)
            }
            if let stage = target.stage {
                LabeledContent(ProductScreenCopy.text("label.target_stage"), value: stage)
            }
        }
        .accessibilityIdentifier("screen.e44.ready")
    }
}

struct ProductScreenBlockedView: View {
    let reference: ProductScreenReference
    let blocker: ProductScreenBlocker

    var body: some View {
        ContentUnavailableView(
            ProductScreenCopy.blockedTitle(),
            systemImage: "lock.shield",
            description: Text(ProductScreenCopy.blockedMessage(blocker))
        )
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .navigationTitle(ProductScreenCopy.title(reference.key))
        .background(DemlemeColor.bg)
        .accessibilityIdentifier("screen.\(reference.key.rawValue).blocked")
    }
}

/// E43 quality deviation view. The record lifecycle endpoint is missing, so this
/// screen shows the unavailable state only. It has no create, update or close action.
struct QualityDeviationScreen: View {
    let reference: ProductScreenReference

    @State private var store = ProductScreenStore<String>()

    var body: some View {
        content
            .navigationTitle(ProductScreenCopy.title(reference.key))
            .background(DemlemeColor.bg)
            .onAppear { store.markUnavailable() }
            .accessibilityIdentifier("screen.e43")
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .unavailable:
            ContentUnavailableView(
                ProductScreenCopy.blockedTitle(),
                systemImage: "lock.shield"
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        default:
            ProgressView(ProductScreenCopy.loading())
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
