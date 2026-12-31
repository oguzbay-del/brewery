import Foundation

/// E49: the fields of a vessel that the iPad changes (`vessels_update`), as on the web. The
/// cleaning status is not here: a CIP record changes it.
enum TankEdit {
    static func target(_ tank: TankSummary) -> RecordEditTarget? {
        guard let version = tank.version else { return nil }
        let kinds = VesselDraft.kinds.map { RecordChoice(id: $0, title: TankDisplay.field($0)) }
        return RecordEditTarget(
            id: tank.id,
            version: version,
            name: TankDisplay.name(tank),
            fields: [
                .text("code", TankDisplay.field("code"), tank.code, limit: 50),
                .text("name", TankDisplay.field("name"), tank.name, limit: 200, empty: .emptyText),
                .choice("kind", TankDisplay.field("kind"), tank.kind, kinds),
                .number("capacity_l", RecordText.text("tank_edit.capacity"), tank.capacityL, isPositive: true),
                .number(
                    "max_pressure_bar", RecordText.text("tank_edit.pressure"), tank.maxPressureBar,
                    isPositive: true, empty: .null
                ),
                .text("notes", TankDisplay.field("notes"), tank.notes, limit: 4000, empty: .null),
            ],
            deleteMessage: [RecordText.text("record.body_tank"), RecordText.text("record.body_restore")]
                .joined(separator: " ")
        )
    }
}
