import Foundation

#if DEBUG
/// Explicit non-production data for previews and geometry UI tests.
struct IPadE01E10UITestFixtureService: IPadE01E10Service {
    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: sectionTitle(screen),
                    records: records(screen)
                )
            ]
        )
    }

    func detail(
        _ screen: IPadScreenKey,
        recordID: String
    ) async throws -> IPadScreenSnapshot {
        IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: IPadText.state("details"),
                    records: [
                        IPadScreenRecord(
                            id: recordID,
                            title: screen.title,
                            summary: IPadText.state("fixture"),
                            fields: []
                        )
                    ]
                )
            ]
        )
    }

    /// Use the same section title that the live service returns for the screen.
    private func sectionTitle(_ screen: IPadScreenKey) -> String {
        switch screen {
        case .e03: IPadText.section(.recipes)
        default: IPadText.state("fixture")
        }
    }

    private func records(_ screen: IPadScreenKey) -> [IPadScreenRecord] {
        if screen == .e03 {
            return (1...3).map { index in
                IPadScreenRecord(
                    id: "fixture-\(screen.rawValue)-\(index)",
                    title: "\(IPadText.state("fixture")) \(index)",
                    summary: IPadText.state("fixture"),
                    fields: [
                        IPadRecordField(
                            label: IPadText.fieldLabel("version"),
                            value: "\(index)"
                        ),
                        IPadRecordField(
                            label: IPadText.state("mode"),
                            value: screen.mode.title(locale: .device)
                        ),
                    ]
                )
            }
        }
        return [
            IPadScreenRecord(
                id: "fixture-\(screen.rawValue)-1",
                title: "\(IPadText.screenTitle(screen)) · \(IPadText.state("fixture")) 1",
                summary: IPadText.state("fixture"),
                fields: [
                    IPadRecordField(
                        label: IPadText.state("mode"),
                        value: screen.mode.title(locale: .device)
                    ),
                    IPadRecordField(label: "Panel", value: screen.panelID),
                ]
            ),
            IPadScreenRecord(
                id: "fixture-\(screen.rawValue)-2",
                title: "\(IPadText.screenTitle(screen)) with a deliberately long record title",
                summary: nil,
                fields: [
                    IPadRecordField(
                        label: IPadText.fieldLabel("status"),
                        value: IPadText.state("fixture")
                    )
                ]
            ),
        ]
    }
}
#endif
