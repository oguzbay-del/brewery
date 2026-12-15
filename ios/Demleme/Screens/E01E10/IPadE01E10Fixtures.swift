import Foundation

#if DEBUG
/// Explicit non-production data for previews and geometry UI tests.
struct IPadE01E10UITestFixtureService: IPadE01E10Service {
    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        if screen == .e09 {
            return Self.productionBoard
        }
        if screen == .e05 {
            return Self.papers
        }
        if screen == .e10 {
            return Self.firstLaunchSnapshot
        }
        if screen == .e03 {
            return Self.boilScheduleRecipes
        }
        if screen == .e04 {
            return Self.e04Overview()
        }
        return Self.placeholder(for: screen)
    }

    func detail(
        _ screen: IPadScreenKey,
        recordID: String
    ) async throws -> IPadScreenSnapshot {
        if screen == .e05 {
            return Self.paperDetail(recordID: recordID)
        }
        if screen == .e04 {
            return Self.e04Detail(recordID: recordID)
        }
        return Self.placeholderDetail(for: screen, recordID: recordID)
    }

    private static func placeholder(for screen: IPadScreenKey) -> IPadScreenSnapshot {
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

    /// The E05 paper records: one brew log, one transfer, one correction.
    private static var papers: IPadScreenSnapshot {
        IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: IPadText.section(.documents),
                    records: [
                        paper(
                            id: "fixture-e05-1",
                            form: "brew_log",
                            contentType: "application/pdf",
                            size: "1024",
                            legalHold: false
                        ),
                        paper(
                            id: "fixture-e05-2",
                            form: "transfer",
                            contentType: "image/jpeg",
                            size: "2048",
                            legalHold: false
                        ),
                        paper(
                            id: "fixture-e05-3",
                            form: "correction",
                            contentType: "application/pdf",
                            size: "512",
                            legalHold: true
                        ),
                    ]
                )
            ]
        )
    }

    private static func paperDetail(recordID: String) -> IPadScreenSnapshot {
        IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: IPadText.section(.documents),
                    records: [
                        paper(
                            id: recordID,
                            form: "brew_log",
                            contentType: "application/pdf",
                            size: "1024",
                            legalHold: false
                        )
                    ]
                )
            ]
        )
    }

    private static func paper(
        id: String,
        form: String,
        contentType: String,
        size: String,
        legalHold: Bool
    ) -> IPadScreenRecord {
        IPadScreenRecord(
            id: id,
            title: form,
            summary: IPadText.state("fixture"),
            fields: [
                IPadRecordField(label: IPadText.fieldLabel("form_type"), value: form),
                IPadRecordField(label: IPadText.fieldLabel("content_type"), value: contentType),
                IPadRecordField(label: IPadText.fieldLabel("size_bytes"), value: size),
                IPadRecordField(
                    label: IPadText.fieldLabel("legal_hold"),
                    value: IPadText.boolean(legalHold)
                ),
            ]
        )
    }

    /// E10 fixture: account, workspace (mode and region) and equipment.
    private static var firstLaunchSnapshot: IPadScreenSnapshot {
        let account = IPadScreenRecord(
            id: "fixture-e10-account",
            title: IPadText.state("account"),
            summary: IPadText.state("signed_in"),
            fields: [
                IPadRecordField(
                    label: IPadText.fieldLabel("display_name"),
                    value: IPadText.state("fixture")
                ),
                IPadRecordField(
                    label: IPadText.fieldLabel("contact_email"),
                    value: IPadText.state("fixture")
                ),
            ]
        )
        let workspace = IPadScreenRecord(
            id: "fixture-e10-workspace",
            title: IPadText.section(.workspaces),
            summary: IPadProductMode.home.title(locale: .device),
            fields: [
                IPadRecordField(
                    label: IPadText.fieldLabel("mode"),
                    value: IPadProductMode.home.title(locale: .device)
                ),
                IPadRecordField(
                    label: IPadText.fieldLabel("region"),
                    value: IPadText.state("fixture")
                ),
            ]
        )
        let equipment = IPadScreenRecord(
            id: "fixture-e10-equipment",
            title: IPadText.state("fixture"),
            summary: nil,
            fields: [
                IPadRecordField(
                    label: IPadText.fieldLabel("kind"),
                    value: IPadText.state("fixture")
                )
            ]
        )
        return IPadScreenSnapshot(
            sections: [
                IPadScreenSection(title: IPadText.section(.account), records: [account]),
                IPadScreenSection(title: IPadText.section(.workspaces), records: [workspace]),
                IPadScreenSection(title: IPadText.section(.equipment), records: [equipment]),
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
extension IPadE01E10UITestFixtureService {
    fileprivate static func placeholderDetail(
        for screen: IPadScreenKey,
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

    fileprivate static func e04Overview() -> IPadScreenSnapshot {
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

    fileprivate static func e04Detail(recordID: String) -> IPadScreenSnapshot {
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
