import Foundation

#if DEBUG
/// Explicit non-production data for previews and geometry UI tests.
struct IPadE01E10UITestFixtureService: IPadE01E10Service {
    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        if screen == .e04 {
            return Self.e04Overview()
        }
        return Self.genericOverview(screen)
    }

    func detail(
        _ screen: IPadScreenKey,
        recordID: String
    ) async throws -> IPadScreenSnapshot {
        if screen == .e04 {
            return Self.e04Detail(recordID: recordID)
        }
        return Self.genericDetail(screen: screen, recordID: recordID)
    }

    private static func genericOverview(_ screen: IPadScreenKey) -> IPadScreenSnapshot {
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

    private static func genericDetail(
        screen: IPadScreenKey,
        recordID: String
    ) -> IPadScreenSnapshot {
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

    private static func e04Overview() -> IPadScreenSnapshot {
        let fixtureValue = IPadText.state("fixture")
        let batches = ["1", "2"].map { index in
            IPadScreenRecord(
                id: "fixture-e04-batch-\(index)",
                title: "\(IPadText.screenTitle(.e04)) \(index)",
                summary: fixtureValue,
                fields: [
                    IPadRecordField(
                        label: IPadText.fieldLabel("status"),
                        value: fixtureValue
                    )
                ]
            )
        }
        return IPadScreenSnapshot(
            sections: [IPadScreenSection(title: IPadText.section(.batches), records: batches)]
        )
    }

    private static func e04Detail(recordID: String) -> IPadScreenSnapshot {
        let fixtureValue = IPadText.state("fixture")
        let steps = ["1", "2"].map { index in
            IPadScreenRecord(
                id: "\(recordID)-step-\(index)",
                title: "\(IPadText.section(.steps)) \(index)",
                summary: fixtureValue,
                fields: [
                    IPadRecordField(
                        label: IPadText.fieldLabel("stage"),
                        value: fixtureValue
                    )
                ]
            )
        }
        let package = IPadScreenRecord(
            id: "\(recordID)-package",
            title: IPadText.section(.brewDayPackage),
            summary: nil,
            fields: [
                IPadRecordField(label: IPadText.fieldLabel("version"), value: "1")
            ]
        )
        return IPadScreenSnapshot(
            sections: [
                IPadScreenSection(title: IPadText.section(.steps), records: steps),
                IPadScreenSection(title: IPadText.section(.brewDayPackage), records: [package]),
            ]
        )
    }
}
#endif
