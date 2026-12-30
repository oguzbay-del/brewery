import Foundation

/// App text of E63. The catalog has only the screen title, so the other strings are here
/// in Turkish and English until the catalog has keys for them.
extension SupportScreenText {
    static func app(locale: KatalogLocale = .device) -> SupportScreenText {
        let tr = locale == .tr
        return SupportScreenText(
            title: UiText.text("support.title", locale: locale),
            searchPlaceholder: tr ? "Yardımda ve taleplerimde ara" : "Search help and my requests",
            helpTitle: tr ? "Yardım" : "Help",
            allArticles: tr ? "Tüm yardım konuları" : "All help topics",
            noArticles: tr ? "Bu aramayla eşleşen yardım konusu yok." : "No help topic matches this search.",
            articleFooter: tr
                ? "Sorun sürüyorsa destek talebi aç."
                : "If this does not solve the problem, open a support request.",
            requestsTitle: tr ? "Taleplerim" : "My requests",
            newRequestTitle: tr ? "Geri bildirim" : "Feedback",
            newRequestButton: tr ? "Talep aç" : "New request",
            kindLabel: tr ? "Tür" : "Type",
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
            noRequestMatch: tr ? "Bu aramayla eşleşen talep yok." : "No request matches this search.",
            noSelection: tr ? "Bir yardım konusu veya talep seç" : "Select a help topic or a request",
            loading: tr ? "Talepler yükleniyor" : "Loading requests",
            loadingRequest: tr ? "Talep yükleniyor" : "Loading the request",
            retracted: tr ? "Mesaj kaldırıldı" : "Message removed",
            edited: tr ? "düzenlendi" : "edited",
            resolvedNote: tr
                ? "Bu talep çözüldü. Yanıt yazarsan yeniden açılır."
                : "This request is resolved. It opens again if you reply.",
            closedNote: tr
                ? "Bu talep kapandı ve yeni mesaj almaz. Sorun sürüyorsa yeni talep aç."
                : "This request is closed and takes no new message. If the problem continues, open a new request.",
            customerAuthor: tr ? "Sen" : "You",
            supportAuthor: tr ? "Destek" : "Support",
            kind: { Self.kindName($0, turkish: tr) },
            topic: { Self.topicName($0, turkish: tr) },
            status: { Self.statusName($0, turkish: tr) },
            failure: { Self.failureText($0, turkish: tr) }
        )
    }

    /// The line under a request. A plain question needs no mark, so only feedback shows its kind.
    func subject(kind value: String, topic name: String) -> String {
        value == "question" ? topic(name) : "\(kind(value)) · \(topic(name))"
    }

    private static func kindName(_ value: String, turkish tr: Bool) -> String {
        let values = tr
            ? ["question": "Soru", "bug": "Hata", "improvement": "İyileştirme", "request": "İstek"]
            : ["question": "Question", "bug": "Bug", "improvement": "Improvement", "request": "Request"]
        return values[value] ?? value
    }

    private static func topicName(_ value: String, turkish tr: Bool) -> String {
        let values = tr
            ? ["account": "Hesap", "subscription": "Abonelik", "recipes": "Tarif", "device": "Cihaz"]
            : ["account": "Account", "subscription": "Subscription", "recipes": "Recipes", "device": "Device"]
        return values[value] ?? (tr ? "Diğer" : "Other")
    }

    private static func statusName(_ value: String, turkish tr: Bool) -> String {
        let values = tr
            ? ["open": "Açık", "answered": "Yanıtlandı", "resolved": "Çözüldü", "closed": "Kapandı"]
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
        case .conflict:
            return SupportFailureText(
                title: tr ? "Talep değişti" : "The request changed",
                message: tr
                    ? "İşlem yapılmadı. Talebin yeni durumuna bak."
                    : "The action was not done. Check the new status of the request."
            )
        case .rateLimited:
            return SupportFailureText(
                title: tr ? "Çok fazla istek" : "Too many requests",
                message: tr ? "Biraz bekle, sonra yeniden dene." : "Wait a moment, then try again."
            )
        case let .unavailable(requestID):
            let suffix = requestID.map { " · \($0)" } ?? ""
            return SupportFailureText(
                title: tr ? "İstek tamamlanamadı" : "The request did not complete",
                message: (tr ? "Yeniden dene." : "Try again.") + suffix
            )
        }
    }
}
