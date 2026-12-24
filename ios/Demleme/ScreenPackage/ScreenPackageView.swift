import SwiftUI

struct ScreenPackageView: View {
    let key: ScreenPackageKey
    let phase: ScreenPackagePhase
    var permission: ScreenPackagePermission = .allowed
    var locale: KatalogLocale = .device
    var onRetry: () -> Void = {}
    var onAction: (String, [String: String]) -> Void = { _, _ in }

    @State private var fieldValues: [String: String] = [:]

    private var copy: ScreenPackageCopy { ScreenPackageCopy.text(for: key, locale: locale) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space6) {
                header
                phaseContent
            }
            .frame(maxWidth: DemlemeMetric.contentMax)
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: .infinity)
        }
        .background(DemlemeColor.bg)
        .accessibilityIdentifier("screen.\(key.rawValue)")
        .newRetryDraft("stock_receive", "recipe_create", "invitations_create")
        .onChange(of: phase) { _, newPhase in
            if case let .ready(snapshot) = newPhase {
                loadFields(from: snapshot)
            }
        }
        .task {
            if case let .ready(snapshot) = phase {
                loadFields(from: snapshot)
            }
        }
    }

    private var header: some View {
        HStack(alignment: .top, spacing: DemlemeMetric.space3) {
            Image(systemName: key.systemImage)
                .font(.title2)
                .foregroundStyle(DemlemeColor.tint)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(copy.title)
                    .font(.largeTitle.weight(.bold))
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                Text(copy.subtitle)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch phase {
        case .idle, .loading:
            ProgressView(copyForState(.loading).title)
                .frame(maxWidth: .infinity, minHeight: 240)
                .accessibilityIdentifier("screen.loading.\(key.rawValue)")
        case let .ready(snapshot):
            readyContent(snapshot)
        case let .empty(message):
            stateView(message, systemImage: "tray")
                .accessibilityIdentifier("screen.empty.\(key.rawValue)")
        case let .error(problem):
            problemView(problem, permission: false)
                .accessibilityIdentifier("screen.error.\(key.rawValue)")
        case let .permission(problem):
            problemView(problem, permission: true)
                .accessibilityIdentifier("screen.permission.\(key.rawValue)")
        }
    }

    @ViewBuilder
    private func readyContent(_ snapshot: ScreenPackageSnapshot) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space5) {
            if let notice = snapshot.notice {
                Callout(tone: .info, title: notice.title, message: notice.detail)
            }
            if case let .denied(reason) = permission {
                problemView(
                    ScreenPackageProblem(
                        title: copyForState(.permission).title,
                        detail: reason,
                        requestID: nil
                    ),
                    permission: true
                )
            } else {
                contentWithInspector(snapshot)
            }
        }
    }

    @ViewBuilder
    private func contentWithInspector(_ snapshot: ScreenPackageSnapshot) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .top, spacing: DemlemeMetric.space4) {
                contentColumn(snapshot)
                    .frame(minWidth: DemlemeMetric.contentMin, maxWidth: .infinity)
                inspector(snapshot)
                    .frame(
                        minWidth: DemlemeMetric.inspectorMin,
                        idealWidth: DemlemeMetric.inspectorIdeal,
                        maxWidth: DemlemeMetric.inspectorMax
                    )
            }
            VStack(alignment: .leading, spacing: DemlemeMetric.space5) {
                contentColumn(snapshot)
                inspector(snapshot)
            }
        }
    }

    private func contentColumn(_ snapshot: ScreenPackageSnapshot) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space5) {
            if !snapshot.metrics.isEmpty {
                LazyVGrid(
                    columns: [GridItem(.adaptive(minimum: 180), spacing: DemlemeMetric.space3)],
                    spacing: DemlemeMetric.space3
                ) {
                    ForEach(snapshot.metrics) { metric in
                        SummaryCard(
                            title: metric.title,
                            value: metric.value,
                            unit: metric.unit,
                            footnote: metric.footnote
                        )
                    }
                }
            }
            ForEach(snapshot.sections) { section in
                sectionView(section)
            }
        }
        .accessibilityElement(children: .contain)
    }

    private func sectionView(_ section: ScreenPackageSection) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(section.title)
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
            VStack(spacing: 0) {
                ForEach(section.rows) { row in
                    rowView(row)
                    if row.id != section.rows.last?.id {
                        Divider()
                    }
                }
            }
            .background(
                DemlemeColor.card,
                in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous)
            )
        }
    }
}

private extension ScreenPackageView {
    private func rowView(_ row: ScreenPackageRow) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(row.title)
                    .font(.body)
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                if let detail = row.detail {
                    Text(detail)
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: DemlemeMetric.space2)
            if let value = row.value {
                HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space1) {
                    Image(systemName: symbol(for: row.tone))
                        .foregroundStyle(color(for: row.tone))
                        .accessibilityHidden(true)
                    Text(value)
                        .font(.callout.weight(.semibold))
                        .monospacedDigit()
                        .foregroundStyle(DemlemeColor.label)
                        .fixedSize(horizontal: false, vertical: true)
                        .multilineTextAlignment(.trailing)
                }
            }
        }
        .frame(minHeight: DemlemeMetric.rowRegular)
        .padding(.horizontal, DemlemeMetric.space4)
        .padding(.vertical, DemlemeMetric.space2)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func inspector(_ snapshot: ScreenPackageSnapshot) -> some View {
        if !snapshot.inspectorFields.isEmpty || !snapshot.actions.isEmpty {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                if case let .readOnly(reason) = permission {
                    Callout(tone: .info, title: reason)
                }
                ForEach(snapshot.inspectorFields) { field in
                    fieldView(field)
                }
                ForEach(snapshot.actions) { action in
                    actionView(action)
                }
            }
            .padding(DemlemeMetric.space4)
            .background(
                DemlemeColor.card,
                in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous)
            )
            .accessibilityElement(children: .contain)
        } else {
            EmptyView()
        }
    }

    private func fieldView(_ field: ScreenPackageField) -> some View {
        let blocked = writeBlocked(requiresWritePermission: field.requiresWritePermission)
        return VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(field.label)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(DemlemeColor.label2)
            TextField(
                field.label,
                text: Binding(
                    get: { fieldValues[field.id] ?? field.value },
                    set: { fieldValues[field.id] = $0 }
                ),
                prompt: Text(field.placeholder)
            )
            .textFieldStyle(.roundedBorder)
            .frame(minHeight: DemlemeMetric.controlHeight)
            .disabled(blocked)
        }
        .accessibilityElement(children: .contain)
    }

    @ViewBuilder
    private func actionView(_ action: ScreenPackageAction) -> some View {
        let blocked = writeBlocked(requiresWritePermission: action.requiresWritePermission)
        if action.tone == .error {
            Button(action.title) {
                onAction(action.id, fieldValues)
            }
            .buttonStyle(.gristoraDestructive)
            .disabled(blocked)
            .frame(maxWidth: .infinity)
            .frame(minHeight: DemlemeMetric.controlHeight)
            .accessibilityHint(blocked ? permissionHint : "")
        } else {
            Button(action.title) {
                onAction(action.id, fieldValues)
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(blocked)
            .frame(maxWidth: .infinity)
            .frame(minHeight: DemlemeMetric.controlHeight)
            .accessibilityHint(blocked ? permissionHint : "")
        }
    }

    private var permissionHint: String {
        if case let .readOnly(reason) = permission { return reason }
        if !key.canSubmit {
            return locale == .tr
                ? "Bu işlem için OpenAPI yazma işlemi yok."
                : "This action has no OpenAPI write operation."
        }
        return copyForState(.permission).detail
    }

    private func writeBlocked(requiresWritePermission: Bool) -> Bool {
        requiresWritePermission && (!permission.canWrite || !key.canSubmit)
    }

    private func color(for tone: ScreenPackageTone) -> Color {
        switch tone {
        case .ok: DemlemeColor.green
        case .warning: DemlemeColor.yellow
        case .error: DemlemeColor.red
        case .info: DemlemeColor.blue
        case .neutral: DemlemeColor.label2
        }
    }

    private func symbol(for tone: ScreenPackageTone) -> String {
        switch tone {
        case .ok: "checkmark.circle.fill"
        case .warning: "exclamationmark.triangle.fill"
        case .error: "xmark.octagon.fill"
        case .info: "info.circle.fill"
        case .neutral: "circle.fill"
        }
    }

    private func stateView(_ message: ScreenPackageMessage, systemImage: String) -> some View {
        ContentUnavailableView {
            Label(message.title, systemImage: systemImage)
        } description: {
            Text(message.detail)
        } actions: {
            Button(copyForState(.retry).title, action: onRetry)
                .buttonStyle(.gristoraSecondary)
        }
        .frame(maxWidth: .infinity, minHeight: 280)
    }

    private func problemView(_ problem: ScreenPackageProblem, permission: Bool) -> some View {
        VStack(spacing: DemlemeMetric.space3) {
            Callout(
                tone: permission ? .warning : .error,
                title: problem.title,
                message: problem.detail
            )
            if let requestID = problem.requestID {
                Text("\(copyForState(.requestID).title): \(requestID)")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(DemlemeColor.label2)
            }
            if !permission {
                Button(copyForState(.retry).title, action: onRetry)
                    .buttonStyle(.gristoraPrimary)
            }
        }
        .frame(maxWidth: .infinity)
    }

    private func loadFields(from snapshot: ScreenPackageSnapshot) {
        for field in snapshot.inspectorFields where fieldValues[field.id] == nil {
            fieldValues[field.id] = field.value
        }
    }

    private enum StateCopy: Hashable {
        case loading
        case permission
        case retry
        case requestID
    }

    private func copyForState(_ state: StateCopy) -> ScreenPackageMessage {
        if locale == .tr {
            switch state {
            case .loading: return .init(title: "Yükleniyor", detail: "İçerik yükleniyor.")
            case .permission: return .init(title: "Erişim yok", detail: "Bu ekranı görüntüleme iznin yok.")
            case .retry: return .init(title: "Yeniden dene", detail: "")
            case .requestID: return .init(title: "İstek kimliği", detail: "")
            }
        }
        switch state {
        case .loading: return .init(title: "Loading", detail: "The content is loading.")
        case .permission: return .init(title: "Access denied", detail: "You cannot view this screen.")
        case .retry: return .init(title: "Try again", detail: "")
        case .requestID: return .init(title: "Request ID", detail: "")
        }
    }
}

@MainActor
struct ScreenPackageServiceView: View {
    let permission: ScreenPackagePermission
    let locale: KatalogLocale
    let onAction: (String, [String: String]) -> Void

    @State private var store: ScreenPackageStore

    init(
        key: ScreenPackageKey,
        service: any ScreenPackageService,
        request: ScreenPackageRequest = .init(),
        permission: ScreenPackagePermission = .allowed,
        locale: KatalogLocale = .device,
        onAction: @escaping (String, [String: String]) -> Void = { _, _ in }
    ) {
        self.permission = permission
        self.locale = locale
        self.onAction = onAction
        _store = State(initialValue: ScreenPackageStore(key: key, service: service, request: request))
    }

    var body: some View {
        ScreenPackageView(
            key: store.key,
            phase: store.phase,
            permission: permission,
            locale: locale,
            onRetry: {
                Task { await store.load(permission: permission) }
            },
            onAction: { action, values in
                Task {
                    if await store.perform(action: action, values: values, permission: permission) {
                        onAction(action, values)
                    }
                }
            }
        )
        .task {
            await store.load(permission: permission)
        }
    }
}

#if DEBUG
#Preview("iPad · light · TR") {
    ScreenPackageView(
        key: .e32,
        phase: .ready(.preview),
        locale: .tr
    )
    .preferredColorScheme(.light)
}

#Preview("iPad · dark · EN") {
    ScreenPackageView(
        key: .e32,
        phase: .ready(.preview),
        locale: .en
    )
    .preferredColorScheme(.dark)
}

#Preview("iPhone · Dynamic Type · TR") {
    ScreenPackageView(
        key: .e31,
        phase: .ready(.preview),
        permission: .readOnly(reason: "Salt okunur"),
        locale: .tr
    )
    .dynamicTypeSize(.accessibility3)
}

#Preview("Permission · EN") {
    ScreenPackageView(
        key: .e41,
        phase: .permission(
            ScreenPackageProblem(
                title: "Invitation access denied",
                detail: "The Team module is required.",
                requestID: "req-preview"
            )
        ),
        locale: .en
    )
}

extension ScreenPackageSnapshot {
    static let preview = ScreenPackageSnapshot(
        metrics: [
            .init(id: "1", title: "Ready", value: "12", unit: "", footnote: nil),
            .init(id: "2", title: "Attention", value: "1", unit: "", footnote: "Server result"),
        ],
        sections: [
            .init(
                id: "items",
                title: "Items",
                rows: [
                    .init(id: "a", title: "House IPA", detail: "B-0012", value: "Scheduled", tone: .info),
                    .init(id: "b", title: "Citra Pale Ale", detail: "B-0013", value: "Ready", tone: .ok),
                ]
            ),
        ],
        inspectorFields: [
            .init(
                id: "date",
                label: "Ready date",
                value: "",
                placeholder: "Server-provided date",
                requiresWritePermission: true
            ),
        ],
        actions: [
            .init(id: "save", title: "Save", tone: .ok, requiresWritePermission: true),
        ],
        notice: nil
    )
}
#endif
