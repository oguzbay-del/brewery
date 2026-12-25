import SwiftUI

/// A short tip on a screen that is hard to use (E63). The web client has the same tips
/// (`web/src/help/text.ts`); the texts here name only what the iPad screen has.
enum ScreenTip: String, CaseIterable {
    case waterMashPH = "water-mash-ph"
    case calibrationMeasurement = "calibration-measurement"
    case importMatches = "import-matches"

    /// Key of the value on this device that tells that the user closed the tip.
    var storageKey: String { "tip.\(rawValue).closed" }

    static func title(locale: KatalogLocale = .device) -> String {
        locale == .tr ? "İpucu" : "Tip"
    }

    static func closeTitle(locale: KatalogLocale = .device) -> String {
        locale == .tr ? "Anladım" : "Got it"
    }

    func message(locale: KatalogLocale = .device) -> String {
        let tr = locale == .tr
        switch self {
        case .waterMashPH:
            let match = UiText.text("e12.match", locale: locale)
            return tr
                ? "Kaynak su, demlemede kullandığın sudur. Önce onu seç, sonra tuz miktarlarını gir. "
                    + "Hedef profil seçersen “\(match)” sana tuz önerir."
                : "Source water is the water you brew with. Pick it first, then enter the salts. "
                    + "If you pick a target profile, “\(match)” suggests salts."
        case .calibrationMeasurement:
            let hot = UiText.text("calibration.measured_hot", locale: locale)
            return tr
                ? "Hacmi ve ekstraktı aynı şıradan al. Hacmi sıcakken ölçtüysen “\(hot)” seçeneğini aç. "
                    + "Ekstraktı sıcaklığa göre düzeltilmiş değer olarak gir."
                : "Take the volume and the extract from the same wort. If you measured the volume hot, turn on "
                    + "“\(hot)”. Enter the extract as a temperature-corrected value."
        case .importMatches:
            return tr
                ? "Uygulamadan önce malzeme eşleşmelerini kontrol et. "
                    + "Bir eşleşmeyi web uygulamasında değiştirebilirsin."
                : "Check the ingredient matches before you apply. You can change a match in the web app."
        }
    }
}

/// Shows the tip until the user closes it one time on this device.
struct ScreenTipView: View {
    private let tip: ScreenTip
    @AppStorage private var isClosed: Bool

    init(_ tip: ScreenTip, store: UserDefaults? = nil) {
        self.tip = tip
        _isClosed = AppStorage(wrappedValue: false, tip.storageKey, store: store)
    }

    var body: some View {
        if !isClosed {
            Callout(
                tone: .info,
                title: ScreenTip.title(),
                message: tip.message(),
                action: CalloutAction(title: ScreenTip.closeTitle()) { isClosed = true }
            )
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("tip.\(tip.rawValue)")
        }
    }
}

#Preview("Screen tips") {
    VStack(spacing: DemlemeMetric.space3) {
        // A separate store, so the preview does not read or change the closed tips of the app.
        ForEach(ScreenTip.allCases, id: \.self) { tip in
            ScreenTipView(tip, store: UserDefaults(suiteName: "preview.tips"))
        }
    }
    .padding()
    .background(DemlemeColor.bg)
}
