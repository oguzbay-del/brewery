import SwiftUI

@MainActor
struct IPadE40SharedUserView: View {
    @State private var store: IPadE40SharedUserStore
    @State private var pin = ""
    @State private var selectedMember: IPadE40SharedUser?

    init(service: any IPadE40SharedUserService) {
        _store = State(initialValue: IPadE40SharedUserStore(service: service))
    }

    var body: some View {
        NavigationStack {
            content
                .padding()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .navigationTitle(IPadText.state("sharedUser.title"))
        }
        .task {
            if case .idle = store.phase {
                await store.load()
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            status(IPadText.state("sharedUser.loading"))
        case .empty:
            message(IPadText.state("sharedUser.empty")) {
                Task { await store.reload() }
            }
        case let .ready(members):
            if let selectedMember {
                pinEntry(for: selectedMember, invalid: false)
            } else {
                memberList(members)
            }
        case .switching:
            status(IPadText.state("sharedUser.switching"))
        case let .switched(member):
            switchedView(member)
        case .invalidPin:
            if let selectedMember {
                pinEntry(for: selectedMember, invalid: true)
            } else {
                message(IPadText.state("sharedUser.error")) {}
            }
        case .permission, .failed:
            message(IPadText.state("sharedUser.error")) {
                Task { await store.reload() }
            }
        }
    }

    private func status(_ text: String) -> some View {
        VStack(spacing: 16) {
            ProgressView()
            Text(text)
                .font(.body)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding()
    }

    private func message(_ text: String, retry: @escaping () -> Void) -> some View {
        VStack(spacing: 16) {
            Text(text)
                .font(.body)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            Button(IPadText.state("sharedUser.retry"), action: retry)
                .buttonStyle(.bordered)
        }
        .frame(maxWidth: 480)
        .padding()
    }

    private func memberList(_ members: [IPadE40SharedUser]) -> some View {
        List(members) { member in
            Button {
                selectedMember = member
                pin = ""
            } label: {
                VStack(alignment: .leading, spacing: 4) {
                    Text(member.displayName)
                        .font(.headline)
                        .fixedSize(horizontal: false, vertical: true)
                    if let detail = member.detail {
                        Text(detail)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 4)
            }
            .buttonStyle(.plain)
        }
        .listStyle(.plain)
    }

    private func pinEntry(for member: IPadE40SharedUser, invalid: Bool) -> some View {
        VStack(spacing: 16) {
            Text(member.displayName)
                .font(.title3)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            SecureField(IPadText.state("sharedUser.pin"), text: $pin)
                .textFieldStyle(.roundedBorder)
                .font(.title3)
                .multilineTextAlignment(.center)
            if invalid {
                Text(IPadText.state("sharedUser.invalidPin"))
                    .font(.callout)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Button(IPadText.state("sharedUser.switchButton")) {
                Task { await submit(member) }
            }
            .buttonStyle(.borderedProminent)
            .disabled(pin.isEmpty)
            Button(IPadText.state("sharedUser.cancel")) {
                cancel()
            }
            .buttonStyle(.bordered)
        }
        .frame(maxWidth: 420)
        .padding()
    }

    private func switchedView(_ member: IPadE40SharedUser) -> some View {
        VStack(spacing: 16) {
            Text(IPadText.state("sharedUser.switched"))
                .font(.headline)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            Text(member.displayName)
                .font(.title3)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            Button(IPadText.state("sharedUser.done")) {
                Task { await store.reload() }
            }
            .buttonStyle(.borderedProminent)
        }
        .frame(maxWidth: 420)
        .padding()
    }

    private func submit(_ member: IPadE40SharedUser) async {
        await store.switchUser(to: member, pin: pin)
        if case .switched = store.phase {
            pin = ""
            selectedMember = nil
        } else if case .invalidPin = store.phase {
            pin = ""
        }
    }

    private func cancel() {
        pin = ""
        selectedMember = nil
    }
}
