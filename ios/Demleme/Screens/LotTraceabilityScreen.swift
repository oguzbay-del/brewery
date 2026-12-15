import SwiftUI

struct LotTraceabilityScreen: View {
    let service: any LotTraceabilityService

    @State private var store = ProductScreenStore<LotTraceabilityResult>()
    @State private var lotID = ""

    var body: some View {
        Form {
            Section {
                LabeledContent(ProductScreenCopy.text("lot.id")) {
                    TextField(ProductScreenCopy.text("lot.id"), text: $lotID)
                        .multilineTextAlignment(.trailing)
                }
            }
            Section {
                Button(ProductScreenCopy.text("lot.load")) {
                    Task { await load() }
                }
                .buttonStyle(.gristoraPrimary)
                .disabled(trimmedLotID.isEmpty || store.phase == .loading)
            }
            phaseContent
        }
        .navigationTitle(ProductScreenCopy.text("screen.e50.title"))
        .accessibilityIdentifier("screen.e50")
    }

    private var trimmedLotID: String {
        lotID.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func load() async {
        let id = trimmedLotID
        guard !id.isEmpty else { return }
        await store.runTraceability(service: service, lotID: id)
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .idle:
            EmptyView()
        case .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(result):
            Section {
                if result.movements.isEmpty {
                    Text(ProductScreenCopy.text("lot.movements.empty"))
                        .foregroundStyle(DemlemeColor.label2)
                } else {
                    ForEach(result.movements) { movement in
                        LabeledContent(movement.kind) {
                            Text("\(UiText.number(movement.quantity)) \(movement.unit)")
                                .monospacedDigit()
                        }
                    }
                }
            } header: {
                Text(ProductScreenCopy.text("lot.movements.title"))
            }
            Section {
                if result.containers.isEmpty {
                    Text(ProductScreenCopy.text("lot.containers.empty"))
                        .foregroundStyle(DemlemeColor.label2)
                } else {
                    ForEach(result.containers) { container in
                        LabeledContent(container.code) {
                            Text(container.status)
                        }
                    }
                }
            } header: {
                Text(ProductScreenCopy.text("lot.containers.title"))
            }
        case .signInRequired, .permissionDenied, .notFound, .failed, .unavailable:
            ProductScreenFailureView(phase: store.phase) {
                Task { await load() }
            }
        }
    }
}
