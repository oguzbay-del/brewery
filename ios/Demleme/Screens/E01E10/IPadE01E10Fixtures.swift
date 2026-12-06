import Foundation

#if DEBUG
/// Explicit non-production data for previews and geometry UI tests.
struct IPadE01E10UITestFixtureService: IPadE01E10Service {
    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        if screen == .e09 {
            return Self.productionBoard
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

    /// E09 production board fixture: one vessel column and one batch column.
    private static let productionBoard = IPadScreenSnapshot(
        sections: [
            IPadScreenSection(
                title: IPadText.section(.vessels),
                records: [
                    IPadScreenRecord(
                        id: "fixture-e09-vessel-1",
                        title: "\(IPadText.section(.vessels)) · \(IPadText.state("fixture")) 1",
                        summary: IPadText.state("fixture"),
                        fields: [
                            IPadRecordField(
                                label: IPadText.fieldLabel("status"),
                                value: IPadText.state("fixture")
                            ),
                            IPadRecordField(
                                label: IPadText.fieldLabel("kind"),
                                value: IPadText.state("fixture")
                            ),
                        ]
                    ),
                    IPadScreenRecord(
                        id: "fixture-e09-vessel-2",
                        title: "\(IPadText.section(.vessels)) · \(IPadText.state("fixture")) 2",
                        summary: nil,
                        fields: [
                            IPadRecordField(
                                label: IPadText.fieldLabel("status"),
                                value: IPadText.state("fixture")
                            )
                        ]
                    ),
                ]
            ),
            IPadScreenSection(
                title: IPadText.section(.batches),
                records: [
                    IPadScreenRecord(
                        id: "fixture-e09-batch-1",
                        title: "\(IPadText.section(.batches)) · \(IPadText.state("fixture")) 1",
                        summary: IPadText.state("fixture"),
                        fields: [
                            IPadRecordField(
                                label: IPadText.fieldLabel("stage"),
                                value: IPadText.state("fixture")
                            ),
                            IPadRecordField(
                                label: IPadText.fieldLabel("status"),
                                value: IPadText.state("fixture")
                            ),
                        ]
                    ),
                    IPadScreenRecord(
                        id: "fixture-e09-batch-2",
                        title: "\(IPadText.section(.batches)) · \(IPadText.state("fixture")) 2",
                        summary: nil,
                        fields: [
                            IPadRecordField(
                                label: IPadText.fieldLabel("stage"),
                                value: IPadText.state("fixture")
                            )
                        ]
                    ),
                ]
            ),
        ]
    )
}
#endif
