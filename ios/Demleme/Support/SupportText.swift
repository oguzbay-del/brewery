import Foundation

/// App text of E63. The catalog has only the screen title, so the other strings are here
/// in Turkish and English until the catalog has keys for them.
extension SupportScreenText {
    static func app(locale: KatalogLocale = .device) -> SupportScreenText {
        let tr = locale == .tr
        return SupportScreenText(
            title: UiText.text("support.title", locale: locale),
            searchPlaceholder: tr ? "Taleplerimde ara" : "Search my requests",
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
            topic: { Self.topicName($0, turkish: tr) },
            status: { Self.statusName($0, turkish: tr) },
            failure: { Self.failureText($0, turkish: tr) }
        )
    }

    private static func topicName(_ value: String, turkish tr: Bool) -> String {
        let values = tr
            ? ["account": "Hesap", "subscription": "Abonelik", "recipes": "Tarif", "device": "Cihaz"]
            : ["account": "Account", "subscription": "Subscription", "recipes": "Recipes", "device": "Device"]
        return values[value] ?? (tr ? "Diğer" : "Other")
    }

    private static func statusName(_ value: String, turkish tr: Bool) -> String {
        let values = tr
            ? ["open": "Açık", "answered": "Yanıtlandı", "resolved": "Çözüldü", "closed": "Kapalı"]
            : ["open": "Open", "answered": "Answered", "resolved": "Resolved", "closed": "Closed"]
        return values[value] ?? value
    }

    private static func failureText(_ failure: SupportFailure, turkish tr: Bool) -> SupportFailureText {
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
}
