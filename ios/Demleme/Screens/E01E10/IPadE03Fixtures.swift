import Foundation

#if DEBUG
extension IPadE01E10UITestFixtureService {
    /// E03 fixture: recipe records, with the section title the live service returns.
    static var boilScheduleRecipes: IPadScreenSnapshot {
        let records = (1...3).map { index in
            IPadScreenRecord(
                id: "fixture-e03-\(index)",
                title: "\(IPadText.state("fixture")) \(index)",
                summary: IPadText.state("fixture"),
                fields: [
                    IPadRecordField(label: IPadText.fieldLabel("version"), value: "\(index)"),
                    IPadRecordField(
                        label: IPadText.state("mode"),
                        value: IPadScreenKey.e03.mode.title(locale: .device)
                    ),
                ]
            )
        }
        return IPadScreenSnapshot(
            sections: [IPadScreenSection(title: IPadText.section(.recipes), records: records)]
        )
    }
}
#endif
