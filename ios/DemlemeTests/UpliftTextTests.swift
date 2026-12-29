@testable import Demleme
import Foundation
import Testing

struct UpliftTextTests {
    @Test func operatorBoardTextIsInTheCatalog() {
        #expect(UiText.text("operator.tanks", locale: .tr) == "Üretim")
        #expect(UiText.text("operator.tanks", locale: .en) == "Production")
        #expect(UiText.text("operator.stage_day", locale: .tr) == "Aşamadaki gün")
        #expect(UiText.text("operator.stage_day", locale: .en) == "Day in stage")
    }

    @Test func everyOperatorCopyTextHasACatalogKey() {
        let copy = OperatorView.Copy()
        let texts = [
            copy.title, copy.alerts, copy.acknowledge, copy.acknowledged, copy.tanks,
            copy.priorityLabel, copy.loading, copy.empty, copy.failure,
            OperatorView.Copy.productionBoard.title,
        ]
        for text in texts {
            #expect(Katalog.trUi[text.key] != nil, "\(text.key)")
            #expect(Katalog.enUi[text.key] != nil, "\(text.key)")
        }
    }

    @Test func packageAndIngredientKindsHaveACatalogKey() {
        let keys = PackageKind.allCases.map(\.name.key)
            + [PackageFillState.empty, .filled, .partial].map(\.text.key)
            + IngredientKind.allCases.map { "ingredient.kind.\($0.rawValue)" }
            + E30DeviceKind.allCases.map(\.catalogKey)
        for key in keys {
            #expect(Katalog.trUi[key] != nil, "\(key)")
            #expect(Katalog.enUi[key] != nil, "\(key)")
        }
    }

    @Test func tankKindsHaveTurkishAndEnglishNames() {
        #expect(UiText.text("production_board.tank_kind_fermenter", locale: .tr) == "Fermentör")
        #expect(UiText.text("production_board.tank_kind_brite", locale: .tr) == "Berraklaştırma tankı")
        #expect(UiText.text("production_board.tank_kind_brite", locale: .en) == "Brite tank")
    }

    // MARK: Units

    @Test func countedUnitsHaveAName() {
        #expect(UiText.quantity(20, unitCode: "pack", locale: .tr) == "20\u{00A0}paket")
        #expect(UiText.quantity(20, unitCode: "pack", locale: .en) == "20\u{00A0}pack")
        #expect(UiText.quantity(3, unitCode: "case", locale: .tr) == "3\u{00A0}koli")
        #expect(UiText.quantity(3, unitCode: "case", locale: .en) == "3\u{00A0}case")
        #expect(UiText.quantity(3, unitCode: "count", locale: .tr) == "3\u{00A0}adet")
        #expect(UiText.unitSymbol("pack", locale: .tr) == "paket")
    }

    @Test func quantityHidesAnUnknownUnitCode() {
        #expect(UiText.quantity(20, unitCode: "no_such_unit", locale: .tr) == "20")
        #expect(UiText.quantity(20, unitCode: "no_such_unit", locale: .en) == "20")
        #expect(UiText.knownUnitSymbol("no_such_unit", locale: .tr) == nil)
    }

    @Test func quantityKeepsASymbolFromTheServer() {
        #expect(UiText.quantity(5, unitCode: "L", locale: .en) == "5\u{00A0}L")
        #expect(UiText.quantity(5, unitCode: "%", locale: .tr) == "5\u{00A0}%")
    }

    // MARK: Notification kinds

    @Test func notificationKindsAreLocalized() {
        #expect(PhoneNotificationKind.task.title(.tr) == "Görev")
        #expect(PhoneNotificationKind.task.title(.en) == "Task")
        #expect(PhoneNotificationKind.stock.title(.tr) == "Stok")
        #expect(PhoneNotificationKind.stock.title(.en) == "Stock")
        for kind in PhoneNotificationKind.allCases {
            #expect(!kind.title(.tr).contains("notification."))
            #expect(!kind.title(.en).contains("notification."))
            #expect(kind.title(.tr) != kind.title(.en))
        }
    }

    @Test func todayNotificationRowShowsTheKindNameAndIcon() {
        let field = PhoneCompactField(id: "note.1", label: "Task", value: "09:00")
        let row = PhoneTodayRow(field, sectionID: "notifications", locale: .tr)
        #expect(row.label == "Görev")
        #expect(row.systemImage == "checklist")

        let reminder = PhoneCompactField(id: "note.2", label: "Hatırlatma", value: "09:00")
        #expect(PhoneTodayRow(reminder, sectionID: "notifications", locale: .tr).systemImage == "clock")

        let other = PhoneCompactField(id: "note.3", label: "Magnum azalıyor", value: "09:00")
        let otherRow = PhoneTodayRow(other, sectionID: "notifications", locale: .tr)
        #expect(otherRow.label == "Magnum azalıyor")
        #expect(otherRow.systemImage == "bell")
    }

    @Test func otherTodayRowsKeepTheirLabel() {
        let field = PhoneCompactField(id: "task.1", label: "Task", value: "11:00")
        let row = PhoneTodayRow(field, sectionID: "due_tasks", locale: .tr)
        #expect(row.label == "Task")
        #expect(row.systemImage == nil)
    }

    // MARK: iPad records

    @Test func iPadRecordShowsNamesInPlaceOfServerCodes() {
        let vessel = IPadServerCode.named(["kind": "fermenter", "name": "FV-1"], locale: .tr)
        #expect(vessel["kind"] as? String == "Fermentör")
        #expect(vessel["name"] as? String == "FV-1")

        let batch = IPadServerCode.named(["stage": "conditioning", "status": "pending"], locale: .tr)
        #expect(batch["stage"] as? String == UiText.text("batches.conditioning", locale: .tr))
        #expect(batch["status"] as? String == "Bekliyor")

        #expect(IPadServerCode.name("mash_step", field: "kind", locale: .tr) == "Mash adımı")
        #expect(IPadServerCode.name("business", field: "mode", locale: .tr) == "İşletme")
    }

    @Test func iPadRecordHidesAnUnknownUnit() {
        #expect(IPadServerCode.named(["unit": "pack"], locale: .tr)["unit"] as? String == "paket")
        #expect(IPadServerCode.named(["unit": "no_such_unit"], locale: .tr)["unit"] == nil)
        #expect(IPadServerCode.named(["quantity": 4], locale: .tr)["quantity"] as? Int == 4)
    }
}
