import Foundation

#if DEBUG
/// Explicit non-production data for previews and geometry UI tests.
struct IPadE01E10UITestFixtureService: IPadE01E10Service {
    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        if screen == .e10 {
            return Self.firstLaunchSnapshot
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
