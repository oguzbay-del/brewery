import Foundation

#if DEBUG
/// Explicit non-production data for previews and geometry UI tests.
struct IPadE01E10UITestFixtureService: IPadE01E10Service {
    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        if screen == .e06 {
            return IPadScreenSnapshot(
                sections: [
                    IPadScreenSection(
                        title: IPadText.section(.fermentation),
                        records: fermentationRecords
                    )
                ]
            )
        }
        let records = [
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
        return IPadScreenSnapshot(
            sections: [IPadScreenSection(title: IPadText.state("fixture"), records: records)]
        )
    }

    func detail(
        _ screen: IPadScreenKey,
        recordID: String
    ) async throws -> IPadScreenSnapshot {
        if screen == .e06 {
            return IPadScreenSnapshot(
                sections: [
                    IPadScreenSection(
                        title: IPadText.section(.measurements),
                        records: fermentationRecords
                    )
                ]
            )
        }
        return IPadScreenSnapshot(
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

    private var fermentationRecords: [IPadScreenRecord] {
        [
            IPadScreenRecord(
                id: "fixture-e06-1",
                title: "\(IPadText.screenTitle(.e06)) · \(IPadText.state("fixture")) 1",
                summary: IPadText.state("fixture"),
                fields: [
                    IPadRecordField(
                        label: IPadText.fieldLabel("batch_id"),
                        value: IPadText.state("fixture")
                    ),
                    IPadRecordField(
                        label: IPadText.fieldLabel("measured_at"),
                        value: IPadText.state("fixture")
                    ),
                    IPadRecordField(
                        label: IPadText.fieldLabel("value"),
                        value: IPadText.state("fixture")
                    ),
                    IPadRecordField(
                        label: IPadText.fieldLabel("status"),
                        value: IPadText.state("fixture")
                    ),
                ]
            ),
            IPadScreenRecord(
                id: "fixture-e06-2",
                title: "\(IPadText.screenTitle(.e06)) · \(IPadText.state("fixture")) 2",
                summary: nil,
                fields: [
                    IPadRecordField(
                        label: IPadText.fieldLabel("value"),
                        value: IPadText.state("fixture")
                    )
                ]
            ),
        ]
    }
}
#endif
