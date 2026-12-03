import Foundation

enum ProductScreenCopy {
    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        let english: [String: String] = [
            "batch.name": "Name",
            "batch.volume": "Volume (L)",
            "batch.equipment": "Equipment ID",
            "batch.notes": "Notes",
            "batch.create": "Create batch",
            "scale.volume": "Batch volume (L)",
            "scale.server_title": "Server preview",
            "scale.server_message": "The server scales the recipe. This screen does not calculate.",
            "scale.batch_volume": "Batch volume",
            "scale.factor": "Server factor",
            "scale.boil_volume": "Boil volume",
            "scale.amounts": "Scaled amounts",
            "result.engine": "Engine",
            "result.source": "Source",
            "screen.select": "Select a screen",
            "screen.owner_package": "IPAD-05 screens",
            "result.color": "Color",
        ]
        let turkish: [String: String] = [
            "batch.name": "Ad",
            "batch.volume": "Hacim (L)",
            "batch.equipment": "Ekipman kimliği",
            "batch.notes": "Notlar",
            "batch.create": "Parti oluştur",
            "scale.volume": "Parti hacmi (L)",
            "scale.server_title": "Sunucu önizlemesi",
            "scale.server_message": "Tarifi sunucu ölçekler. Bu ekran hesap yapmaz.",
            "scale.batch_volume": "Parti hacmi",
            "scale.factor": "Sunucu çarpanı",
            "scale.boil_volume": "Kaynatma hacmi",
            "scale.amounts": "Ölçeklenen miktarlar",
            "result.engine": "Motor",
            "result.source": "Kaynak",
            "screen.select": "Ekran seç",
            "screen.owner_package": "IPAD-05 ekranları",
            "result.color": "Renk",
        ]
        let table = locale == .tr ? turkish : english
        return localized(key, fallback: table[key] ?? key, locale: locale)
    }

    static func title(_ key: ProductScreenKey, locale: KatalogLocale = .device) -> String {
        let turkish: [ProductScreenKey: String] = [
            .e42: "Denetim kaydı",
            .e43: "Sapma kaydı",
            .e44: "Etiket bilgisi",
            .e45: "Günlük tank turu",
            .e46: "Parti başlat",
            .e47: "Tarifi ölçekle",
            .e48: "Hesap",
            .e49: "Tank detayı",
            .e50: "Lot izlenebilirliği",
            .e51: "Nasıl hesaplandı",
        ]
        let english: [ProductScreenKey: String] = [
            .e42: "Audit log",
            .e43: "Quality deviation",
            .e44: "Label information",
            .e45: "Daily tank round",
            .e46: "Start batch",
            .e47: "Scale recipe",
            .e48: "Account",
            .e49: "Tank detail",
            .e50: "Lot traceability",
            .e51: "How it was calculated",
        ]
        let fallback = (locale == .tr ? turkish : english)[key] ?? key.rawValue
        return localized("title.\(key.rawValue)", fallback: fallback, locale: locale)
    }

    static func mode(_ mode: ProductScreenMode, locale: KatalogLocale = .device) -> String {
        let fallback = switch (mode, locale) {
        case (.home, .tr): "Ev"
        case (.business, .tr): "İşletme"
        case (.businessTwo, .tr): "İşletme 2. sürüm"
        case (.home, .en): "Home"
        case (.business, .en): "Business"
        case (.businessTwo, .en): "Business v2"
        }
        return localized("mode.\(mode.rawValue)", fallback: fallback, locale: locale)
    }

    static func blockedTitle(locale: KatalogLocale = .device) -> String {
        localized(
            "blocked.title",
            fallback: locale == .tr ? "API veya sahiplik bekleniyor" : "API or owner work is pending",
            locale: locale
        )
    }

    static func blockedMessage(
        _ blocker: ProductScreenBlocker,
        locale: KatalogLocale = .device
    ) -> String {
        let fallback: String = switch blocker {
        case .missingAuthorizedAPI:
            locale == .tr
                ? "Bu ekran için yetkili bir okuma veya işlem API sözleşmesi yok. Örnek veri gösterilmiyor."
                : "This screen has no authorized read or action API contract. Sample data is not shown."
        case .activeSecurityOwner:
            locale == .tr
                ? "Hesap ve güvenlik akışı başka bir etkin sahibin kapsamındadır."
                : "The account and security flow belongs to another active owner."
        case let .activePullRequest(number):
            locale == .tr
                ? "Bu kapsam açık #\(number) incelemesine aittir. İkinci bir uygulama yapılmaz."
                : "This scope belongs to open review #\(number). A duplicate implementation is not created."
        }
        return localized("blocked.\(String(describing: blocker))", fallback: fallback, locale: locale)
    }

    static func loading(locale: KatalogLocale = .device) -> String {
        localized(
            "loading",
            fallback: locale == .tr ? "Sunucudan yükleniyor" : "Loading from the server",
            locale: locale
        )
    }

    static func signIn(locale: KatalogLocale = .device) -> String {
        localized(
            "sign_in",
            fallback: locale == .tr
                ? "Bu ekran için yeniden giriş gerekir."
                : "Sign in again to open this screen.",
            locale: locale
        )
    }

    static func permission(locale: KatalogLocale = .device) -> String {
        localized(
            "permission",
            fallback: locale == .tr
                ? "Bu ekran için iznin yok."
                : "You do not have permission for this screen.",
            locale: locale
        )
    }

    static func notFound(locale: KatalogLocale = .device) -> String {
        localized(
            "not_found",
            fallback: locale == .tr ? "Kayıt artık yok." : "The record no longer exists.",
            locale: locale
        )
    }

    static func loadError(locale: KatalogLocale = .device) -> String {
        localized(
            "load_error",
            fallback: locale == .tr ? "Kayıt yüklenemedi." : "The record could not be loaded.",
            locale: locale
        )
    }

    static func retry(locale: KatalogLocale = .device) -> String {
        localized(
            "retry",
            fallback: locale == .tr ? "Yeniden dene" : "Try again",
            locale: locale
        )
    }

    static func calculationPartial(locale: KatalogLocale = .device) -> String {
        let fallback = locale == .tr
            ? "Sunucu yalnız hesap sonucunu ve motor sürümünü verir. "
                + "Formül açıklaması ayrı API olmadan gösterilmez."
            : "The server returns calculated values and the engine version. "
                + "Formula details are not shown without a dedicated API."
        return localized(
            "calculation_partial",
            fallback: fallback,
            locale: locale
        )
    }

    private static func localized(
        _ key: String,
        fallback: String,
        locale: KatalogLocale
    ) -> String {
        UiText.text("screens.e42_e51.\(key)", locale: locale, fallback: fallback)
    }
}
