import SwiftUI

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

#Preview("E63 iPad split light TR") {
    let detail = SupportViewPreview.detail
    SupportView(
        store: SupportStore(
            service: FixtureSupportService(requests: [detail])
        ),
        text: .preview(locale: .tr)
    )
    .preferredColorScheme(.light)
}

#Preview("E63 iPad split light EN") {
    let detail = SupportViewPreview.detail
    SupportView(
        store: SupportStore(
            service: FixtureSupportService(requests: [detail])
        ),
        text: .preview(locale: .en)
    )
    .preferredColorScheme(.light)
}

#Preview("E63 iPad split dark TR") {
    let detail = SupportViewPreview.detail
    SupportView(
        store: SupportStore(
            service: FixtureSupportService(requests: [detail])
        ),
        text: .preview(locale: .tr)
    )
    .preferredColorScheme(.dark)
}

#Preview("E63 iPad split dark EN") {
    let detail = SupportViewPreview.detail
    SupportView(
        store: SupportStore(
            service: FixtureSupportService(requests: [detail])
        ),
        text: .preview(locale: .en)
    )
    .preferredColorScheme(.dark)
}

#Preview("E63 iPad split empty") {
    SupportView(
        store: SupportStore(
            service: FixtureSupportService(requests: [])
        ),
        text: .preview(locale: .en)
    )
    .preferredColorScheme(.light)
}

#Preview("E63 iPad split Dynamic Type (accessibility5)") {
    let detail = SupportViewPreview.detail
    SupportView(
        store: SupportStore(
            service: FixtureSupportService(requests: [detail])
        ),
        text: .preview(locale: .en)
    )
    .environment(\.dynamicTypeSize, .accessibility5)
}
#endif
