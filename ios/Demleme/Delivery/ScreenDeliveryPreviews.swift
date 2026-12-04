#if DEBUG
import SwiftUI

private struct PreviewScreenDeliveryService: ScreenDeliveryService {
    let records: [ScreenDeliveryRecord]

    func load(cursor: String?) async throws -> ScreenDeliveryPage {
        ScreenDeliveryPage(records: records, nextCursor: nil)
    }
}

private func previewLabels(language: KatalogLocale) -> ScreenDeliveryLabels {
    if language == .tr {
        return ScreenDeliveryLabels(
            title: "Su ve pH",
            loading: "Yükleniyor",
            empty: "Profil yok",
            error: "Profiller yüklenemedi",
            retry: "Yeniden dene",
            loadMore: "Daha fazla",
            signIn: "Giriş yapın",
            permissionDenied: "Bu ekran için yetki yok",
            selectItem: "Bir profil seçin",
            requestID: "İstek kimliği",
            fieldNames: [
                "calcium_mg_l": "Kalsiyum",
                "magnesium_mg_l": "Magnezyum",
                "sodium_mg_l": "Sodyum",
                "sulfate_mg_l": "Sülfat",
                "chloride_mg_l": "Klorür",
                "bicarbonate_mg_l": "Bikarbonat",
            ],
            fallbackItem: "Kayıt"
        )
    }
    return ScreenDeliveryLabels(
        title: "Water and pH",
        loading: "Loading",
        empty: "No profiles",
        error: "Could not load profiles",
        retry: "Retry",
        loadMore: "Load more",
        signIn: "Sign in",
        permissionDenied: "No permission for this screen",
        selectItem: "Select a profile",
        requestID: "Request ID",
        fieldNames: [
            "calcium_mg_l": "Calcium",
            "magnesium_mg_l": "Magnesium",
            "sodium_mg_l": "Sodium",
            "sulfate_mg_l": "Sulfate",
            "chloride_mg_l": "Chloride",
            "bicarbonate_mg_l": "Bicarbonate",
        ],
        fallbackItem: "Record"
    )
}

private func previewScreen(language: KatalogLocale) -> some View {
    let service = PreviewScreenDeliveryService(records: [
        ScreenDeliveryRecord(
            id: "pale",
            title: "Pale Ale",
            subtitle: "SO₄ / Cl",
            status: nil,
            fields: [
                ScreenDeliveryField(id: "calcium_mg_l", value: "120"),
                ScreenDeliveryField(id: "magnesium_mg_l", value: "10"),
                ScreenDeliveryField(id: "sodium_mg_l", value: "15"),
                ScreenDeliveryField(id: "sulfate_mg_l", value: "220"),
                ScreenDeliveryField(id: "chloride_mg_l", value: "95"),
                ScreenDeliveryField(id: "bicarbonate_mg_l", value: "40"),
            ]
        ),
    ])
    return HostedScreenDeliveryScreen(
        service: service,
        labels: previewLabels(language: language),
        presentation: .water
    )
}

#Preview("E12 · 11-inch portrait · TR · accessibility 3", traits: .fixedLayout(width: 834, height: 1194)) {
    NavigationStack {
        previewScreen(language: .tr)
    }
    .environment(\.dynamicTypeSize, .accessibility3)
    .preferredColorScheme(.light)
}

#Preview("E12 · 11-inch landscape · EN · dark", traits: .fixedLayout(width: 1194, height: 834)) {
    NavigationStack {
        previewScreen(language: .en)
    }
    .preferredColorScheme(.dark)
}

#Preview("E12 · 13-inch portrait · TR · dark", traits: .fixedLayout(width: 1024, height: 1366)) {
    NavigationStack {
        previewScreen(language: .tr)
    }
    .preferredColorScheme(.dark)
}

#Preview("E12 · 13-inch landscape · EN · accessibility 2", traits: .fixedLayout(width: 1366, height: 1024)) {
    NavigationStack {
        previewScreen(language: .en)
    }
    .environment(\.dynamicTypeSize, .accessibility2)
    .preferredColorScheme(.light)
}
#endif
