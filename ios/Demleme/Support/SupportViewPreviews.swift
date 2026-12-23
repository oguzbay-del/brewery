import SwiftUI

#if DEBUG
extension SupportScreenText {
    static func preview(locale: KatalogLocale) -> SupportScreenText { .app(locale: locale) }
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
