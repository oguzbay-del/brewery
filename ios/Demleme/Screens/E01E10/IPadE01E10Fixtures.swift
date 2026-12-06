import Foundation

#if DEBUG
/// Explicit non-production data for previews and geometry UI tests.
struct IPadE01E10UITestFixtureService: IPadE01E10Service {
    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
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
}

/// Explicit non-production settings data for previews and UI tests.
struct IPadE01E10SettingsFixtureService: IPadE01E10Service {
    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        Self.snapshot
    }

    func detail(
        _ screen: IPadScreenKey,
        recordID: String
    ) async throws -> IPadScreenSnapshot {
        Self.snapshot
    }

    static let snapshot = IPadScreenSnapshot(
        sections: [
            IPadScreenSection(
                title: IPadText.section(.settings),
                records: [
                    IPadScreenRecord(
                        id: "fixture-e08-settings",
                        title: IPadText.section(.settings),
                        summary: nil,
                        fields: [
                            IPadRecordField(
                                label: IPadText.fieldLabel("color_unit"),
                                value: "srm"
                            ),
                            IPadRecordField(
                                label: IPadText.fieldLabel("gravity_unit"),
                                value: "sg"
                            ),
                        ]
                    )
                ]
            ),
            IPadScreenSection(
                title: IPadText.section(.modules),
                records: [
                    IPadScreenRecord(
                        id: "fixture-e08-module-core",
                        title: "core",
                        summary: nil,
                        fields: [
                            IPadRecordField(
                                label: IPadText.fieldLabel("enabled"),
                                value: IPadText.boolean(true)
                            ),
                            IPadRecordField(
                                label: IPadText.fieldLabel("read_only"),
                                value: IPadText.boolean(false)
                            ),
                        ]
                    )
                ]
            ),
        ]
    )
}
#endif
