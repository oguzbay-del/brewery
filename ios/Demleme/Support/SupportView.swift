import SwiftUI

struct SupportScreenText: Sendable {
    let title: String
    let searchPlaceholder: String
    let requestsTitle: String
    let newRequestTitle: String
    let newRequestButton: String
    let topicLabel: String
    let titleLabel: String
    let titlePlaceholder: String
    let messageLabel: String
    let messagePlaceholder: String
    let sendButton: String
    let cancelButton: String
    let retryButton: String
    let replyPlaceholder: String
    let replyButton: String
    let resolveButton: String
    let emptyTitle: String
    let emptyMessage: String
    let noSelection: String
    let loading: String
    let customerAuthor: String
    let supportAuthor: String
    let topic: @Sendable (String) -> String
    let status: @Sendable (String) -> String
    let failure: @Sendable (SupportFailure) -> SupportFailureText
}

struct SupportFailureText: Sendable, Equatable {
    let title: String
    let message: String
}

/// E63 pane-yd. The view owns no catalog or navigation rule; an app adapter supplies
/// localized catalog text. The split list-detail composition adapts to iPad and iPhone.
struct SupportView: View {
    let store: SupportStore
    let text: SupportScreenText

    @State private var searchText = ""
    @State private var showingComposer = false

    var body: some View {
        NavigationSplitView {
            requestList
                .navigationTitle(text.title)
                .toolbar {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            showingComposer = true
                        } label: {
                            Label(text.newRequestButton, systemImage: "plus")
                        }
                        .accessibilityIdentifier("support.create")
                    }
                }
        } detail: {
            if let detail = store.detail {
                SupportRequestDetailView(store: store, detail: detail, text: text)
                    .id(detail.request.id)
            } else {
                ContentUnavailableView(
                    text.noSelection,
                    systemImage: "questionmark.bubble"
                )
                .accessibilityIdentifier("support.detail.empty")
            }
        }
        .searchable(text: $searchText, placement: .sidebar, prompt: text.searchPlaceholder)
        .task { await store.load() }
        .sheet(isPresented: $showingComposer) {
            NewSupportRequestView(store: store, text: text)
        }
        .background(DemlemeColor.bg.ignoresSafeArea())
    }

    @ViewBuilder
    private var requestList: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(text.loading)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("support.loading")
        case .empty:
            ContentUnavailableView(
                text.emptyTitle,
                systemImage: "questionmark.bubble",
                description: Text(text.emptyMessage)
            )
            .accessibilityIdentifier("support.empty")
        case let .failed(failure):
            failureView(failure)
        case .ready:
            let requests = store.requests(matching: searchText)
            if requests.isEmpty {
                ContentUnavailableView.search(text: searchText)
                    .accessibilityIdentifier("support.search.empty")
            } else {
                List(selection: selection) {
                    ForEach(requests) { request in
                        SupportRequestRow(request: request, text: text)
                            .tag(request.id)
                            .accessibilityIdentifier("support.request.\(request.id.uuidString)")
                    }
                }
                .accessibilityIdentifier("support.request_list")
            }
        }
    }

    private var selection: Binding<UUID?> {
        Binding(
            get: { store.selectedRequestID },
            set: { id in Task { await store.select(id) } }
        )
    }

    private func failureView(_ failure: SupportFailure) -> some View {
        let value = text.failure(failure)
        return Callout(
            tone: .error,
            title: value.title,
            message: value.message,
            action: CalloutAction(title: text.retryButton) {
                Task { await store.load() }
            }
        )
        .padding(DemlemeMetric.space3)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .accessibilityIdentifier("support.error")
    }
}

private struct SupportRequestRow: View {
    let request: SupportRequest
    let text: SupportScreenText

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
                Text("#\(request.publicNumber)")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(DemlemeColor.tint)
                Spacer(minLength: 0)
                StatusBadge(
                    tone: Self.tone(for: request.status),
                    label: text.status(request.status),
                    systemImage: Self.symbol(for: request.status)
                )
            }
            Text(request.title)
                .font(.body.weight(.medium))
                .foregroundStyle(DemlemeColor.label)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
            Text(text.topic(request.topic))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
        }
        .padding(.vertical, DemlemeMetric.space1)
        .accessibilityElement(children: .combine)
    }

    static func tone(for status: String) -> GristoraTone {
        switch status {
        case "answered": .info
        case "resolved": .ok
        case "closed": .neutral
        default: .warning
        }
    }

    static func symbol(for status: String) -> String {
        switch status {
        case "answered": "bubble.left.and.text.bubble.right.fill"
        case "resolved": "checkmark.circle.fill"
        case "closed": "lock.fill"
        default: "circle.fill"
        }
    }
}

private struct SupportRequestDetailView: View {
    let store: SupportStore
    let detail: SupportRequestDetail
    let text: SupportScreenText

    @State private var reply = ""

    private var canReply: Bool {
        detail.request.status != "closed"
    }

    private var canResolve: Bool {
        ["open", "answered"].contains(detail.request.status)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                header
                if let failure = store.actionFailure {
                    failureCallout(failure)
                }
                ForEach(detail.messages) { message in
                    messageView(message)
                }
                if canReply {
                    replyBox
                }
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle("#\(detail.request.publicNumber)")
        .toolbar {
            if canResolve {
                ToolbarItem(placement: .primaryAction) {
                    Button(text.resolveButton) {
                        Task { await store.resolve() }
                    }
                    .disabled(store.isSaving)
                    .accessibilityIdentifier("support.resolve")
                }
            }
        }
        .accessibilityIdentifier("support.detail")
        .background(DemlemeColor.bg.ignoresSafeArea())
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
                Text(detail.request.title)
                    .font(.title2.bold())
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                StatusBadge(
                    tone: SupportRequestRow.tone(for: detail.request.status),
                    label: text.status(detail.request.status),
                    systemImage: SupportRequestRow.symbol(for: detail.request.status)
                )
            }
            Text(text.topic(detail.request.topic))
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
        }
        .accessibilityElement(children: .combine)
    }

    private var replyBox: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(text.messageLabel)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(DemlemeColor.label)
            TextEditor(text: $reply)
                .frame(minHeight: 96)
                .scrollContentBackground(.hidden)
                .padding(DemlemeMetric.space2)
                .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
                .accessibilityLabel(text.replyPlaceholder)
                .accessibilityIdentifier("support.reply.body")
            Button(text.replyButton) {
                Task {
                    if await store.reply(body: reply) {
                        reply = ""
                    }
                }
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(store.isSaving || reply.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            .accessibilityIdentifier("support.reply")
        }
    }

    private func messageView(_ message: SupportMessage) -> some View {
        HStack {
            if message.author == .staff { Spacer(minLength: DemlemeMetric.space6) }
            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                Text(message.author == .customer ? text.customerAuthor : text.supportAuthor)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(message.author == .customer ? DemlemeColor.tint : DemlemeColor.label2)
                Text(message.retracted ? "" : message.body)
                    .font(.body)
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                Text(message.createdAt.formatted(date: .abbreviated, time: .shortened))
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
            .padding(DemlemeMetric.space3)
            .frame(maxWidth: DemlemeMetric.formMax, alignment: .leading)
            .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
            if message.author == .customer { Spacer(minLength: DemlemeMetric.space6) }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("support.message.\(message.id.uuidString)")
    }

    private func failureCallout(_ failure: SupportFailure) -> some View {
        let value = text.failure(failure)
        return Callout(tone: .error, title: value.title, message: value.message)
            .accessibilityIdentifier("support.action.error")
    }
}

private struct NewSupportRequestView: View {
    let store: SupportStore
    let text: SupportScreenText

    @Environment(\.dismiss) private var dismiss
    @State private var topic = "recipes"
    @State private var title = ""
    @State private var body = ""

    var body: some View {
        NavigationStack {
            Form {
                Picker(text.topicLabel, selection: $topic) {
                    ForEach(["account", "subscription", "recipes", "device", "other"], id: \.self) { value in
                        Text(text.topic(value)).tag(value)
                    }
                }
                Section {
                    TextField(text.titlePlaceholder, text: $title, axis: .vertical)
                        .lineLimit(2)
                        .accessibilityLabel(text.titleLabel)
                        .accessibilityIdentifier("support.create.title")
                    TextEditor(text: $body)
                        .frame(minHeight: 120)
                        .accessibilityLabel(text.messagePlaceholder)
                        .accessibilityIdentifier("support.create.body")
                }
                if let failure = store.actionFailure {
                    let value = text.failure(failure)
                    Callout(tone: .error, title: value.title, message: value.message)
                        .accessibilityIdentifier("support.create.error")
                }
            }
            .navigationTitle(text.newRequestTitle)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(text.cancelButton) { dismiss() }
                        .disabled(store.isSaving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(text.sendButton) {
                        let draft = NewSupportRequest(
                            topic: topic,
                            title: title,
                            body: body,
                            relatedRecordKind: nil,
                            relatedRecordID: nil
                        )
                        Task {
                            if await store.create(draft) {
                                dismiss()
                            }
                        }
                    }
                    .disabled(store.isSaving || !SupportStore.validates(
                        draft: NewSupportRequest(
                            topic: topic,
                            title: title,
                            body: body,
                            relatedRecordKind: nil,
                            relatedRecordID: nil
                        )
                    ))
                    .accessibilityIdentifier("support.create.send")
                }
            }
            .interactiveDismissDisabled(store.isSaving)
        }
    }
}

#if DEBUG
extension SupportScreenText {
    static func preview(locale: KatalogLocale) -> SupportScreenText {
        let tr = locale == .tr
        return SupportScreenText(
            title: tr ? "Yardım ve destek" : "Help and support",
            searchPlaceholder: tr ? "Yardımda ara" : "Search help",
            requestsTitle: tr ? "Taleplerim" : "My requests",
            newRequestTitle: tr ? "Yeni talep" : "New request",
            newRequestButton: tr ? "Talep aç" : "New request",
            topicLabel: tr ? "Konu" : "Topic",
            titleLabel: tr ? "Başlık" : "Title",
            titlePlaceholder: tr ? "Talep başlığı" : "Request title",
            messageLabel: tr ? "Mesaj" : "Message",
            messagePlaceholder: tr ? "Sorunu açıkla" : "Describe the problem",
            sendButton: tr ? "Gönder" : "Send",
            cancelButton: tr ? "Vazgeç" : "Cancel",
            retryButton: tr ? "Yeniden dene" : "Try again",
            replyPlaceholder: tr ? "Yanıt yaz" : "Write a reply",
            replyButton: tr ? "Yanıtla" : "Reply",
            resolveButton: tr ? "Çözüldü" : "Resolved",
            emptyTitle: tr ? "Talep yok" : "No requests",
            emptyMessage: tr ? "Açtığın destek talepleri burada görünür." : "Your support requests appear here.",
            noSelection: tr ? "Bir talep seç" : "Select a request",
            loading: tr ? "Talepler yükleniyor" : "Loading requests",
            customerAuthor: tr ? "Sen" : "You",
            supportAuthor: tr ? "Destek" : "Support",
            topic: { value in
                let values = tr
                    ? ["account": "Hesap", "subscription": "Abonelik", "recipes": "Tarif", "device": "Cihaz"]
                    : ["account": "Account", "subscription": "Subscription", "recipes": "Recipes", "device": "Device"]
                return values[value] ?? (tr ? "Diğer" : "Other")
            },
            status: { value in
                let values = tr
                    ? ["open": "Açık", "answered": "Yanıtlandı", "resolved": "Çözüldü", "closed": "Kapalı"]
                    : ["open": "Open", "answered": "Answered", "resolved": "Resolved", "closed": "Closed"]
                return values[value] ?? value
            },
            failure: { failure in
                switch failure {
                case .unauthenticated:
                    return SupportFailureText(
                        title: tr ? "Giriş gerekir" : "Sign in required",
                        message: tr ? "Bu talebi görmek için giriş yap." : "Sign in to view this request."
                    )
                case .forbidden:
                    return SupportFailureText(
                        title: tr ? "Yetki yok" : "Access denied",
                        message: tr ? "Bu iş için çalışma alanı yetkisi gerekir." : "Workspace permission is required."
                    )
                case let .unavailable(requestID):
                    let suffix = requestID.map { " · \($0)" } ?? ""
                    return SupportFailureText(
                        title: tr ? "Talep yüklenemedi" : "Could not load request",
                        message: (tr ? "Yeniden dene." : "Try again.") + suffix
                    )
                }
            }
        )
    }
}

@MainActor
private enum SupportViewPreview {
    static var detail: SupportRequestDetail {
        let request = SupportRequest(
            id: UUID(uuidString: "00000000-0000-0000-0000-000000004182")!,
            publicNumber: 4_182,
            topic: "recipes",
            title: "Tarif listesinde görünmüyor",
            status: "answered",
            relatedRecordKind: nil,
            relatedRecordID: nil,
            previousRequestID: nil,
            createdAt: Date(),
            updatedAt: Date(),
            version: 2
        )
        return SupportRequestDetail(
            request: request,
            messages: [
                SupportMessage(
                    id: UUID(),
                    author: .customer,
                    body: "Hazy IPA tarifim listede görünmüyor.",
                    retracted: false,
                    editedAt: nil,
                    attachmentCount: 0,
                    createdAt: Date().addingTimeInterval(-7200),
                    version: 1
                ),
                SupportMessage(
                    id: UUID(),
                    author: .staff,
                    body: "Kaydı geri getirdik. Lütfen yeniden deneyin.",
                    retracted: false,
                    editedAt: nil,
                    attachmentCount: 0,
                    createdAt: Date().addingTimeInterval(-600),
                    version: 1
                )
            ]
        )
    }
}

#Preview("E63 iPad light TR") {
    let detail = SupportViewPreview.detail
    SupportView(
        store: SupportStore(
            service: FixtureSupportService(requests: [detail])
        ),
        text: .preview(locale: .tr)
    )
    .preferredColorScheme(.light)
}

#Preview("E63 iPad dark EN") {
    let detail = SupportViewPreview.detail
    SupportView(
        store: SupportStore(
            service: FixtureSupportService(requests: [detail])
        ),
        text: .preview(locale: .en)
    )
    .preferredColorScheme(.dark)
}

#Preview("E63 Dynamic Type") {
    let detail = SupportViewPreview.detail
    SupportView(
        store: SupportStore(
            service: FixtureSupportService(requests: [detail])
        ),
        text: .preview(locale: .en)
    )
    .environment(\.dynamicTypeSize, .accessibility3)
}
#endif
