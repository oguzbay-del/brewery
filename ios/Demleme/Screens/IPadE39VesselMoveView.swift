import SwiftUI

struct IPadE39VesselMoveView: View {
    @State private var store: IPadE39VesselMoveStore
    @State private var fromID: String?
    @State private var toID: String?
    @State private var amountText = ""
    @State private var lossText = ""
    @State private var kind = IPadE39VesselMoveKind.transfer

    init(service: any IPadE39VesselMoveService) {
        _store = State(initialValue: IPadE39VesselMoveStore(service: service))
    }

    init(api: APIClient) {
        self.init(service: LiveIPadE39VesselMoveService(api: api))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space5) {
                    phaseContent
                }
                .padding(DemlemeMetric.space4)
                .frame(maxWidth: DemlemeMetric.formMax, alignment: .leading)
                .frame(maxWidth: .infinity)
            }
            .background(DemlemeColor.bg)
            .navigationTitle(UiText.text(Keys.title))
            .alert(
                UiText.text("e39.repeat.title"),
                isPresented: asksRepeat,
                presenting: store.repeatQuestion,
                actions: { request in repeatActions(request) },
                message: { _ in Text(UiText.text("e39.repeat.message")) }
            )
        }
        .task {
            await store.load()
        }
        .newRetryDraft("vessels_transfer")
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(UiText.text(Keys.loading))
                .frame(maxWidth: .infinity, alignment: .leading)
        case let .ready(snapshot), let .submitting(snapshot):
            form(snapshot)
        case let .success(snapshot):
            success(snapshot)
        case let .permission(failure), let .failed(failure):
            failureView(failure)
        }
    }

    @ViewBuilder
    private func form(_ snapshot: IPadE39VesselMoveSnapshot) -> some View {
        Text(UiText.text(Keys.instructions))
            .font(.subheadline)
            .foregroundStyle(DemlemeColor.label2)
            .fixedSize(horizontal: false, vertical: true)

        messages

        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            kindPicker

            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                label(Keys.from)
                Picker(UiText.text(Keys.from), selection: $fromID) {
                    Text(UiText.text(Keys.choose))
                        .tag(String?.none)
                    ForEach(store.vessels) { vessel in
                        Text(vessel.name)
                            .tag(Optional(vessel.id))
                    }
                }
                .pickerStyle(.menu)
                .labelsHidden()
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                label(Keys.to)
                Picker(UiText.text(Keys.to), selection: $toID) {
                    Text(UiText.text(Keys.choose))
                        .tag(String?.none)
                    ForEach(store.vessels) { vessel in
                        Text(vessel.name)
                            .tag(Optional(vessel.id))
                    }
                }
                .pickerStyle(.menu)
                .labelsHidden()
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                label(Keys.amount)
                TextField(UiText.text(Keys.amount), text: $amountText)
                    .textFieldStyle(.roundedBorder)
                    .keyboardType(.decimalPad)
            }

            lossField

            Button(action: submit) {
                Text(UiText.text(Keys.transfer))
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(!canSubmit)
        }
        .padding(DemlemeMetric.space4)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous)
        )

        if store.isSubmitting {
            ProgressView(UiText.text(Keys.submitting))
                .frame(maxWidth: .infinity, alignment: .leading)
        }

        occupancyList(snapshot.vessels)
    }

    @ViewBuilder
    private func success(_ snapshot: IPadE39VesselMoveSnapshot) -> some View {
        Text(UiText.text(Keys.success))
            .font(.headline)
            .fixedSize(horizontal: false, vertical: true)

        occupancyList(snapshot.vessels)

        Button {
            store.dismissSuccess()
        } label: {
            Text(UiText.text(Keys.done))
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(.gristoraPrimary)
    }

    @ViewBuilder
    private func failureView(_ failure: IPadScreenFailure) -> some View {
        Text(failureText(failure))
            .fixedSize(horizontal: false, vertical: true)

        Button {
            Task {
                await store.reload()
            }
        } label: {
            Text(UiText.text(Keys.retry))
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(.gristoraPrimary)
    }

    @ViewBuilder
    private func occupancyList(_ vessels: [IPadE39VesselOccupancy]) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(UiText.text(Keys.occupancies))
                .font(.headline)

            if vessels.isEmpty {
                Text(UiText.text(Keys.empty))
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                LazyVGrid(
                    columns: [GridItem(.adaptive(minimum: DemlemeMetric.sidebarIdeal), spacing: DemlemeMetric.space3)],
                    alignment: .leading,
                    spacing: DemlemeMetric.space3
                ) {
                    ForEach(vessels) { vessel in
                        occupancyCard(vessel)
                    }
                }
            }
        }
    }

    private func occupancyCard(_ vessel: IPadE39VesselOccupancy) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(vessel.name)
                .font(.headline)
                .fixedSize(horizontal: false, vertical: true)

            if let occupied = vessel.occupied {
                labeledValue(Keys.occupied, occupied)
            }
            if let capacity = vessel.capacity {
                labeledValue(Keys.capacity, capacity)
            }
            if let fillPercent = vessel.fillPercent {
                labeledValue(Keys.fillPercent, fillPercent)
            }
            if let status = vessel.status {
                Text(status)
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(DemlemeMetric.space4)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
    }

    private func labeledValue(_ key: String, _ value: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
            Text(UiText.text(key))
                .font(.caption)
                .foregroundStyle(DemlemeColor.label2)
            Text(value)
                .font(.body)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var canSubmit: Bool {
        guard store.canRecord,
              !store.isSubmitting,
              let fromID,
              let toID,
              fromID != toID,
              let amountL,
              amountL > 0,
              loss != .invalid
        else {
            return false
        }
        return true
    }

    private var amountL: Double? {
        DailyInput.amount(amountText)
    }

    private var loss: IPadE39VesselLoss {
        IPadE39VesselLoss(lossText, amountL: amountL)
    }

    private func submit() {
        guard let fromID, let toID, let amountL, loss != .invalid else { return }
        let lossL = loss.litres
        Task {
            await store.transfer(from: fromID, to: toID, amountL: amountL, lossL: lossL, kind: kind)
        }
    }

    private func failureText(_ failure: IPadScreenFailure) -> String {
        switch failure {
        case .signInRequired:
            UiText.text(Keys.signInRequired)
        case .forbidden:
            UiText.text(Keys.forbidden)
        case .noWorkspace:
            UiText.text(Keys.noWorkspace)
        case .unavailable:
            UiText.text(Keys.unavailable)
        case .request:
            UiText.text(Keys.requestFailed)
        }
    }
}

private extension IPadE39VesselMoveView {
    var lossField: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            label(Keys.loss)
            TextField(UiText.text(Keys.loss), text: $lossText)
                .textFieldStyle(.roundedBorder)
                .keyboardType(.decimalPad)
                .accessibilityLabel(Text(UiText.text(Keys.loss)))
                .accessibilityIdentifier("e39.loss")
            if loss == .invalid {
                Text(UiText.text("e39.loss_invalid"))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.red)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    @ViewBuilder
    var messages: some View {
        if !store.canRecord {
            Callout(tone: .warning, title: UiText.text(Keys.forbidden))
        }
        if let notice = store.notice {
            Callout(tone: .error, title: noticeText(notice))
                .accessibilityIdentifier("e39.notice")
        }
    }

    var kindPicker: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            label(Keys.kind)
            Picker(UiText.text(Keys.kind), selection: $kind) {
                ForEach(IPadE39VesselMoveKind.allCases, id: \.self) { kind in
                    Text(UiText.text("tank_movement.kind_\(kind.rawValue)"))
                        .tag(kind)
                }
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("e39.kind")
            Text(UiText.text("e39.note.\(kind.rawValue)"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    var asksRepeat: Binding<Bool> {
        Binding(
            get: { store.repeatQuestion != nil },
            set: { isShown in
                if !isShown { store.cancelRepeat() }
            }
        )
    }

    @ViewBuilder
    func repeatActions(_ request: IPadE39VesselMoveRequest) -> some View {
        Button(UiText.text(Keys.retry)) { answer(request, .retry) }
        Button(UiText.text("e39.repeat.new")) { answer(request, .newMovement) }
        Button(UiText.text("common.cancel"), role: .cancel) {}
    }

    func answer(_ request: IPadE39VesselMoveRequest, _ choice: IPadE39VesselRepeat) {
        Task {
            await store.transfer(
                from: request.fromVesselID,
                to: request.toVesselID,
                amountL: request.amountL,
                lossL: request.lossL,
                kind: request.kind,
                repeating: choice
            )
        }
    }

    func noticeText(_ failure: TankWriteFailure) -> String {
        if failure.status == 403 { return UiText.text(Keys.forbidden) }
        if !failure.isFinal { return UiText.text(Keys.uncertain) }
        return failure.message(prefix: "e39.error_code.", fallback: UiText.text(Keys.requestFailed))
    }

    func label(_ key: String) -> some View {
        Text(UiText.text(key))
            .font(.caption)
            .foregroundStyle(DemlemeColor.label2)
    }
}

private enum Keys {
    static let title = "e39.title"
    static let kind = "e39.kind"
    static let uncertain = "e39.uncertain"
    static let instructions = "e39.instructions"
    static let from = "e39.from"
    static let to = "e39.to"
    static let amount = "e39.amount"
    static let loss = "e39.loss"
    static let choose = "e39.choose"
    static let transfer = "e39.transfer"
    static let submitting = "e39.submitting"
    static let success = "e39.success"
    static let done = "e39.done"
    static let retry = "e39.retry"
    static let loading = "e39.loading"
    static let empty = "e39.empty"
    static let occupancies = "e39.occupancies"
    static let occupied = "e39.occupied"
    static let capacity = "e39.capacity"
    static let fillPercent = "e39.fill_percent"
    static let signInRequired = "e39.error.sign_in_required"
    static let forbidden = "e39.error.forbidden"
    static let noWorkspace = "e39.error.no_workspace"
    static let unavailable = "e39.error.unavailable"
    static let requestFailed = "e39.error.request"
}
