@testable import Demleme
import Foundation
import Testing

@MainActor
struct UpliftDataPresentationTests {
    @Test func tabularValueInsertsNonBreakingSpaceBeforeUnit() {
        #expect(TabularValue.display("14 gün") == "14\(SummaryCard.unitSeparator)gün")
        #expect(TabularValue.display("20.6 °C") == "20.6\(SummaryCard.unitSeparator)°C")
        #expect(TabularValue.display("1.082") == "1.082")
        #expect(SummaryCard.figure("48", unit: "kg") == "48\(SummaryCard.unitSeparator)kg")
        #expect(SummaryCard.figure("12", unit: "") == "12")
        #expect(SummaryCard.figure("", unit: "°C") == "°C")
        #expect(TabularValue.display("14\(SummaryCard.unitSeparator)gün") == "14\(SummaryCard.unitSeparator)gün")
    }

    @Test func calendarParserUsesRecipeNameNotRawVersionId() {
        let options = IPadCalendarRecipeParser.options(
            from: [
                [
                    "id": "r1",
                    "name": "Pale ale",
                    "approved_version_id": "11111111-1111-1111-1111-111111111111",
                    "draft_version_id": "22222222-2222-2222-2222-222222222222",
                ],
                [
                    "id": "r2",
                    "name": "Draft only",
                    "approved_version_id": NSNull(),
                    "draft_version_id": "33333333-3333-3333-3333-333333333333",
                ],
                ["id": "r3", "name": "No version"],
            ],
            locale: .en
        )
        #expect(options.map(\.name) == ["Pale ale", "Draft only", "No version"])
        #expect(options[0].versions.map(\.id) == [
            "11111111-1111-1111-1111-111111111111",
            "22222222-2222-2222-2222-222222222222",
        ])
        #expect(options[0].versions.map(\.label) == [
            IPadCalendarCopy.approved(.en),
            IPadCalendarCopy.draft(.en),
        ])
        #expect(options[1].versions.map(\.label) == [IPadCalendarCopy.draft(.en)])
        #expect(options[2].versions.isEmpty)
        #expect(options[0].preferredVersionID == "11111111-1111-1111-1111-111111111111")
    }

    @Test func calendarCopyIsCorrectInTurkishAndEnglish() {
        #expect(IPadCalendarCopy.recipe(.tr) == "Tarif")
        #expect(IPadCalendarCopy.recipe(.en) == "Recipe")
        #expect(IPadCalendarCopy.version(.tr) == "Sürüm")
        #expect(IPadCalendarCopy.version(.en) == "Version")
        #expect(IPadCalendarCopy.approved(.tr) == "Yayımlanan")
        #expect(IPadCalendarCopy.draft(.tr) == "Taslak")
        #expect(IPadCalendarCopy.choose(.en) == "Choose a recipe")
    }

    @Test func operatorTaskDoesNotUseHpBandFill() {
        #expect(OperatorISA101.taskFillIsBand == false)
        #expect(StatusBadge.tone(forPriority: 1) == .error)
        #expect(StatusBadge.tone(forPriority: 2) == .warning)
        #expect(StatusBadge.systemImage(forPriority: 1) == "xmark.octagon.fill")
    }

    @Test func operatorEmptyTankCopyIsLocalized() {
        #expect(OperatorISA101.emptyCopy(locale: .tr) == "Veri yok")
        #expect(OperatorISA101.emptyCopy(locale: .en) == "No data")
        #expect(OperatorISA101.deviationWord(priority: 1, locale: .en) == "Alarm")
        #expect(OperatorISA101.deviationWord(priority: 2, locale: .tr) == "Uyarı")
        #expect(OperatorISA101.deviationWord(priority: 3, locale: .en) == "Caution")
    }

    @Test func operatorEmptyTankHasNoData() {
        let empty = OperatorTank(
            id: "fv4",
            vessel: "Fermenter 4",
            batch: "",
            stage: "",
            values: [],
            task: nil
        )
        let full = OperatorTank(
            id: "fv1",
            vessel: "FV1",
            batch: "Stout",
            stage: "Fermentation",
            values: [
                DeliveryLabelValue(
                    id: "day",
                    label: DeliveryText(key: "operator.stage_day", fallback: "Day in stage"),
                    value: "3"
                ),
            ],
            task: nil
        )
        #expect(!OperatorISA101.tankHasData(empty))
        #expect(OperatorISA101.tankHasData(full))
    }

    @Test func stockAmountKeepsUnitWithNonBreakingSpace() {
        #expect(StockShoppingView.amountKeepsUnit(2, "count", locale: .en))
        #expect(StockShoppingView.amountKeepsUnit(1.5, "kg", locale: .en))
        #expect(StockShoppingView.amount(3, "count", locale: .en).contains(SummaryCard.unitSeparator))
        #expect(StockShoppingView.rowIcon == "shippingbox")
    }
}

@MainActor
struct UpliftCalendarStoreTests {
    @Test func storeStillAcceptsAVersionUUID() async {
        let version = "11111111-1111-1111-1111-111111111111"
        let service = UpliftCalendarStub(
            recipes: [
                IPadCalendarRecipeOption(
                    id: "r1",
                    name: "Pale ale",
                    versions: [
                        IPadCalendarRecipeVersion(id: version, label: "Approved"),
                    ]
                ),
            ]
        )
        let store = IPadE32CalendarStore(service: service)
        store.setRecipeVersionID(" \(version) ")
        #expect(store.canPlan)
        #expect(store.recipeVersionID == version)

        await store.load()
        #expect(store.selectedRecipeID == "r1")
        store.setSelectedRecipeID("r1")
        #expect(store.recipeVersionID == version)
    }

    @Test func pickerSetsVersionFromRecipeName() async {
        let approved = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
        let draft = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
        let service = UpliftCalendarStub(
            recipes: [
                IPadCalendarRecipeOption(
                    id: "r1",
                    name: "Pale ale",
                    versions: [
                        IPadCalendarRecipeVersion(id: approved, label: "Approved"),
                        IPadCalendarRecipeVersion(id: draft, label: "Draft"),
                    ]
                ),
            ]
        )
        let store = IPadE32CalendarStore(service: service)
        await store.load()
        store.setSelectedRecipeID("r1")
        #expect(store.recipeVersionID == approved)
        #expect(store.canPlan)
        store.setRecipeVersionID(draft)
        #expect(store.recipeVersionID == draft)
        #expect(store.selectedRecipe?.name == "Pale ale")
    }
}

private struct UpliftCalendarStub: IPadE32CalendarService {
    var recipes: [IPadCalendarRecipeOption] = []
    var versions: [IPadCalendarRecipeVersion] = []

    func loadCalendar(range _: IPadCalendarRange) async throws -> IPadScreenSnapshot {
        IPadScreenSnapshot(sections: [])
    }

    func plan(_: IPadCalendarPlanRequest) async throws -> IPadScreenSnapshot {
        IPadScreenSnapshot(sections: [])
    }

    func loadRecipes() async throws -> [IPadCalendarRecipeOption] {
        recipes
    }

    func loadRecipeVersions(recipeID _: String) async throws -> [IPadCalendarRecipeVersion] {
        versions
    }
}
