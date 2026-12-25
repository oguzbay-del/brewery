import SwiftUI

/// The public pages with the privacy policy and the terms of use. App Review wants them where the
/// user signs in and where the user buys the subscription.
enum LegalPage: String, CaseIterable, Identifiable {
    case privacy
    case terms

    var id: String { rawValue }

    /// The site has the English pages at its root and the Turkish pages below `/tr`.
    func url(locale: KatalogLocale = .device) -> URL? {
        URL(string: "https://gristora.com/\(locale == .tr ? "tr/" : "")\(rawValue)/")
    }

    /// The shared catalog has no keys for these texts. They are equal to the texts on the web.
    func title(locale: KatalogLocale = .device) -> String {
        switch self {
        case .privacy: locale == .tr ? "Gizlilik Politikası" : "Privacy Policy"
        case .terms: locale == .tr ? "Kullanım Şartları" : "Terms of Use"
        }
    }
}

/// A section of a `Form` with the links to the two pages. They open in the browser.
struct LegalLinksSection: View {
    var body: some View {
        Section {
            ForEach(LegalPage.allCases) { page in
                if let url = page.url() {
                    Link(destination: url) {
                        Text(page.title())
                            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    }
                    .accessibilityIdentifier("legal.\(page.rawValue)")
                }
            }
        }
    }
}

#Preview("Legal links") {
    Form { LegalLinksSection() }
}
