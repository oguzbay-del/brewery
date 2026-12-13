import Foundation

#if DEBUG
extension IPadE01E10UITestFixtureService {
    /// E09 production board fixture: one vessel column and one batch column.
    static let productionBoard = IPadScreenSnapshot(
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
