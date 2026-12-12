import Foundation

#if DEBUG
/// Explicit non-production data for previews and geometry UI tests.
struct IPadE01E10UITestFixtureService: IPadE01E10Service {
    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        if screen == .e10 {
            return Self.firstLaunchSnapshot
        }
        return IPadScreenSnapshot(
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
#endif
