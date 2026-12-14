import Foundation

/// Text for the E44 label information view.
enum LabelInformationCopy {
    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return table[key] ?? english[key] ?? key
    }

    private static let english: [String: String] = [
        "label.code": "Label code",
        "label.resolve": "Look up",
        "label.target_only_title": "Target only",
        "label.target_only_message": "Enter a label code. The screen shows the target of the code only.",
        "label.target": "Target",
        "label.target_kind": "Kind",
        "label.target_code": "Code",
        "label.target_name": "Name",
        "label.target_stage": "Stage",
    ]

    private static let turkish: [String: String] = [
        "label.code": "Etiket kodu",
        "label.resolve": "Sorgula",
        "label.target_only_title": "Yalnız hedef",
        "label.target_only_message": "Bir etiket kodu girin. Ekran yalnız kodun hedefini gösterir.",
        "label.target": "Hedef",
        "label.target_kind": "Tür",
        "label.target_code": "Kod",
        "label.target_name": "Ad",
        "label.target_stage": "Aşama",
    ]
}
