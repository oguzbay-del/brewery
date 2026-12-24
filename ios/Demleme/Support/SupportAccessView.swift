import SwiftUI

/// Text of the support access sheet, in Turkish and English until the catalog has keys for it.
enum SupportAccessText: String {
    case title, grantSection, hours, onlyRequest, grant, grantsSection, noGrants, revoke
    case active, expired, revoked, emergency, endsAt, actionsSection, noActions
    case loading, retry, close, forbidden, failed, stepUp, explain
    case open, until, giveToRequest, giveToRequestHint

    static func text(_ key: SupportAccessText, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return table[key] ?? key.rawValue
    }

    static func failure(_ failure: SupportGrantFailure, locale: KatalogLocale = .device) -> String {
        switch failure {
        case .stepUpRequired: text(.stepUp, locale: locale)
        case .other(.forbidden): text(.forbidden, locale: locale)
        case .other: text(.failed, locale: locale)
        }
    }

    static func until(_ date: Date, locale: KatalogLocale = .device) -> String {
        let time = date.formatted(date: .abbreviated, time: .shortened)
        return text(.until, locale: locale).replacingOccurrences(of: "{time}", with: time)
    }

    static let english: [SupportAccessText: String] = [
        .title: "Support access",
        .grantSection: "Give access",
        .hours: "Hours",
        .onlyRequest: "Link to this request",
        .grant: "Give access",
        .grantsSection: "Access grants",
        .noGrants: "No access was given.",
        .revoke: "Revoke",
        .active: "Active",
        .expired: "Expired",
        .revoked: "Revoked",
        .emergency: "Emergency access",
        .endsAt: "Ends",
        .actionsSection: "Support operations",
        .noActions: "The support team did no operation.",
        .loading: "Loading support access",
        .retry: "Try again",
        .close: "Close",
        .forbidden: "Only a user with the support permission can see and give access.",
        .failed: "The request did not complete.",
        .stepUp: "Confirm with your passkey. If you have no passkey, sign in again. Then try again.",
        .explain: "The support team can see your content only while a grant is active.",
        .open: "Support access is open",
        .until: "Until {time}",
        .giveToRequest: "Support can see my data",
        .giveToRequestHint: "72 hours; then it closes by itself. The support team cannot change your data.",
    ]

    static let turkish: [SupportAccessText: String] = [
        .title: "Destek erişimi",
        .grantSection: "Erişim ver",
        .hours: "Saat",
        .onlyRequest: "Bu talebe bağla",
        .grant: "Erişim ver",
        .grantsSection: "Erişim izinleri",
        .noGrants: "Erişim verilmedi.",
        .revoke: "Geri al",
        .active: "Etkin",
        .expired: "Süresi doldu",
        .revoked: "Geri alındı",
        .emergency: "Acil erişim",
        .endsAt: "Bitiş",
        .actionsSection: "Destek işlemleri",
        .noActions: "Destek ekibi bir işlem yapmadı.",
        .loading: "Destek erişimi yükleniyor",
        .retry: "Yeniden dene",
        .close: "Kapat",
        .forbidden: "Erişimi yalnız destek yetkisi olan kullanıcı görür ve verir.",
        .failed: "İstek tamamlanamadı.",
        .stepUp: "Geçiş anahtarınla onayla. Geçiş anahtarın yoksa yeniden giriş yap. Sonra tekrar dene.",
        .explain: "Destek ekibi içeriğini yalnız etkin bir izin varken görür.",
        .open: "Destek erişimi açık",
        .until: "{time} tarihine kadar",
        .giveToRequest: "Destek verilerimi görebilir",
        .giveToRequestHint: "72 saat; sonra kendiliğinden kapanır. Destek ekibi verini değiştiremez.",
    ]
}

/// E63 (`pane-yd`): the time-limited support access grant and the access history.
struct SupportAccessView: View {
    let store: SupportAccessStore
    /// The selected request. A grant can be limited to it.
    let request: SupportRequest?

    @Environment(\.dismiss) private var dismiss
    @State private var hours = 72
    @State private var onlyRequest = true
    @State private var ceremonies = SystemSignInCeremonies()

    var body: some View {
        NavigationStack {
            content
                .navigationTitle(SupportAccessText.text(.title))
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(SupportAccessText.text(.close)) { dismiss() }
                    }
                }
        }
        .task { await store.load() }
        .accessibilityIdentifier("support.access.sheet")
        .newRetryDraft("supportgrant_create")
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(SupportAccessText.text(.loading))
        case .failed(.forbidden):
            ContentUnavailableView(SupportAccessText.text(.forbidden), systemImage: "lock")
                .accessibilityIdentifier("support.access.forbidden")
        case .failed:
            Callout(
                tone: .error,
                title: SupportAccessText.text(.failed),
                action: CalloutAction(title: SupportAccessText.text(.retry)) {
                    Task { await store.load() }
                }
            )
            .padding(DemlemeMetric.space4)
            .accessibilityIdentifier("support.access.error")
        case let .ready(history):
            List {
                grantSection
                grantsSection(history.grants)
                actionsSection(history.actions)
            }
        }
    }

    private var grantSection: some View {
        Section {
            Picker(SupportAccessText.text(.hours), selection: $hours) {
                ForEach(SupportAccessStore.hourChoices, id: \.self) { value in
                    Text(String(value)).tag(value)
                }
            }
            if let request {
                Toggle("\(SupportAccessText.text(.onlyRequest)) · #\(request.publicNumber)", isOn: $onlyRequest)
            }
            Button(SupportAccessText.text(.grant)) {
                let requestID = onlyRequest ? request?.id : nil
                Task {
                    await store.grant(
                        hours: hours,
                        requestID: requestID,
                        passkeyCheck: { try await ceremonies.assertPasskey($0) }
                    )
                }
            }
            .disabled(store.isSaving)
            .accessibilityIdentifier("support.access.grant")
            if let failure = store.actionFailure {
                Callout(tone: .error, title: SupportAccessText.failure(failure))
                .accessibilityIdentifier("support.access.action_error")
            }
        } header: {
            Text(SupportAccessText.text(.grantSection))
        } footer: {
            Text(SupportAccessText.text(.explain))
        }
    }

    private func grantsSection(_ grants: [SupportGrant]) -> some View {
        Section(SupportAccessText.text(.grantsSection)) {
            if grants.isEmpty {
                Text(SupportAccessText.text(.noGrants))
                    .accessibilityIdentifier("support.access.empty")
            }
            ForEach(grants) { grant in
                // The state changes to "Expired" while the sheet is open.
                TimelineView(.periodic(from: .now, by: 30)) { context in
                    grantRow(grant, state: grant.state(at: context.date))
                }
            }
        }
    }

    private func grantRow(_ grant: SupportGrant, state: SupportGrantState) -> some View {
        HStack(spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(stateName(state))
                    .font(.body.weight(.medium))
                Text("\(SupportAccessText.text(.endsAt)): \(formatted(grant.endsAt))")
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                if grant.emergency {
                    Text(SupportAccessText.text(.emergency))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
            Spacer(minLength: 0)
            if state == .active {
                Button(SupportAccessText.text(.revoke), role: .destructive) {
                    Task { await store.revoke(id: grant.id) }
                }
                .frame(minHeight: DemlemeMetric.tapMin)
                .disabled(store.isSaving)
            }
        }
        .accessibilityIdentifier("support.access.grant.\(grant.id.uuidString)")
    }

    private func actionsSection(_ actions: [SupportStaffAction]) -> some View {
        Section(SupportAccessText.text(.actionsSection)) {
            if actions.isEmpty {
                Text(SupportAccessText.text(.noActions))
            }
            ForEach(Array(actions.enumerated()), id: \.offset) { _, action in
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text("\(action.action) · \(action.staffRole)")
                    Text("\(formatted(action.at)) · \(action.reason)")
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
        }
    }

    private func stateName(_ state: SupportGrantState) -> String {
        switch state {
        case .active: SupportAccessText.text(.active)
        case .expired: SupportAccessText.text(.expired)
        case .revoked: SupportAccessText.text(.revoked)
        }
    }

    private func formatted(_ date: Date) -> String {
        date.formatted(date: .abbreviated, time: .shortened)
    }
}
