@testable import Demleme
import Testing

struct PhoneE01E11ScopeTests {
    @Test func packageOwnsOnlyTheAssignedKeys() {
        #expect(
            PhoneE01E11Key.allCases.map(\.rawValue)
                == ["e01", "e03", "e04", "e05", "e06", "e07", "e08", "e09", "e10", "e11"]
        )
    }

    @Test func conceptPanelsMatchTheScreenMatrix() {
        let panels = PhoneE01E11Key.allCases.map(\.conceptPanelID)
        #expect(
            panels == [
                "pane-wiz", "pane-tl", "pane-bd", "pane-pp", "pane-fe",
                "pane-inv", "pane-st", "pane-pr", "pane-ob", "pane-rl",
            ]
        )
    }

    /// Issue #1269: the recipe editor is iPad and web work. iPhone has no E02 screen.
    @Test func recipeEditorIsNotAnIPhoneScreen() {
        #expect(PhoneE01E11Key.allCases.contains { $0.rawValue == "e02" } == false)
        #expect(PhoneE01E11Key.allCases.map(\.conceptPanelID).contains("pane-ed") == false)
    }

    @Test func modeScopeMatchesTheIPhonePlan() {
        #expect(PhoneE01E11Key.e01.scope(in: .home) == .full)
        #expect(PhoneE01E11Key.e01.scope(in: .business) == .unavailable)
        #expect(PhoneE01E11Key.e09.scope(in: .home) == .unavailable)
        #expect(PhoneE01E11Key.e09.scope(in: .business) == .readOnly)
        #expect(PhoneE01E11Key.e10.scope(in: .home) == .full)
        #expect(PhoneE01E11Key.e10.scope(in: .business) == .full)
    }

    @Test func e03BoilProgramIsReadOnlyInBothModes() {
        #expect(PhoneE01E11Key.e03.scope(in: .home) == .readOnly)
        #expect(PhoneE01E11Key.e03.scope(in: .business) == .readOnly)
    }

    @Test func e03BoilProgramHasNoMutationActions() {
        #expect(PhoneE01E11Key.e03.allowedActions.isEmpty)
    }

    @Test func e03BoilProgramUsesOnlyRecipeReadOperations() {
        #expect(PhoneE01E11Key.e03.apiOperations == ["recipe_list", "recipe_get"])
    }

    @Test func e03PresentationHidesCallerActions() {
        let presentation = PhoneE01E11Presentation(
            screen: .e03,
            title: "Boil program",
            fields: [
                PhoneE01E11Field(id: "step", label: "Step", value: "Boil 60 min"),
            ],
            actions: [
                PhoneE01E11ActionItem(action: .completeStep, label: "Complete step"),
                PhoneE01E11ActionItem(action: .recordMeasurement, label: "Record measurement"),
            ]
        )

        #expect(presentation.allowedActions(in: .home).isEmpty)
        #expect(presentation.allowedActions(in: .business).isEmpty)
    }

    @Test func e04ScopeMatchesTheIPhonePlan() {
        #expect(PhoneE01E11Key.e04.scope(in: .home) == .shortActions)
        #expect(PhoneE01E11Key.e04.scope(in: .business) == .shortActions)
    }

    /// Issue #1271: E04 is brew day on iPhone. The user completes a step and
    /// records a measurement. Batch planning is iPad and web work.
    @Test func e04ScopeValueIsShortActionsInEachMode() {
        let screen = PhoneE01E11Key.e04
        #expect(screen.conceptPanelID == "pane-bd")
        #expect(screen.scope(in: .home) == .shortActions)
        #expect(screen.scope(in: .business) == .shortActions)
        #expect(screen.allowedActions == [.completeStep, .recordMeasurement])
        #expect(screen.allowedActions.contains(.startBatch) == false)
        #expect(
            screen.apiOperations
                == [
                    "batch_get",
                    "batchstep_list",
                    "batchstep_update",
                    "measurement_create",
                    "brewdaypackage_latest",
                    "brewdaypackage_create",
                ]
        )
    }

    /// Issue #1271: the compact adapter keeps only the allowed brew day actions.
    @Test func e04CompactAdapterHidesActionsThatThePlanDoesNotAllow() {
        let presentation = PhoneE01E11Presentation(
            screen: .e04,
            title: "Brew day",
            fields: [
                PhoneE01E11Field(id: "status", label: "Status", value: "Boil"),
            ],
            actions: [
                PhoneE01E11ActionItem(action: .completeStep, label: "Complete step"),
                PhoneE01E11ActionItem(action: .recordMeasurement, label: "Record measurement"),
                PhoneE01E11ActionItem(action: .startBatch, label: "Start batch"),
                PhoneE01E11ActionItem(action: .receiveStock, label: "Receive stock"),
            ]
        )

        for mode in [PhoneE01E11Mode.home, .business] {
            #expect(
                presentation.allowedActions(in: mode).map(\.action)
                    == [.completeStep, .recordMeasurement]
            )
        }
    }

    @Test func e01IsFullInHomeModeAndUnavailableInBusinessMode() {
        let screen = PhoneE01E11Key.e01
        #expect(screen.scope(in: .home) == .full)
        #expect(screen.scope(in: .business) == .unavailable)
        #expect(screen.allowedActions == [.startRecipeWizard, .startBatch])

        let presentation = PhoneE01E11Presentation(
            screen: .e01,
            title: "Recipe wizard",
            fields: [],
            actions: [
                PhoneE01E11ActionItem(action: .startRecipeWizard, label: "Create recipe"),
                PhoneE01E11ActionItem(action: .startBatch, label: "Start batch"),
                PhoneE01E11ActionItem(action: .receiveStock, label: "Receive stock"),
            ]
        )

        #expect(
            presentation.allowedActions(in: .home).map(\.action)
                == [.startRecipeWizard, .startBatch]
        )
        #expect(presentation.allowedActions(in: .business).isEmpty)
    }

    @Test func readOnlyScreensExposeNoMutationActions() {
        for screen in [PhoneE01E11Key.e03, .e06, .e09] {
            #expect(screen.allowedActions.isEmpty)
        }
    }

    @Test func fermentationScreenIsReadOnlyInEachMode() {
        #expect(PhoneE01E11Key.e06.scope(in: .home) == .readOnly)
        #expect(PhoneE01E11Key.e06.scope(in: .business) == .readOnly)
        #expect(PhoneE01E11Key.e06.allowedActions.isEmpty)
        #expect(
            PhoneE01E11Key.e06.apiOperations
                == ["batch_list", "batch_get", "measurement_list"]
        )
    }

    @Test func fermentationScreenHidesMeasurementEntryInTheCompactAdapter() {
        let presentation = PhoneE01E11Presentation(
            screen: .e06,
            title: "Fermentation",
            fields: [
                PhoneE01E11Field(id: "gravity", label: "Gravity", value: "1.012"),
            ],
            actions: [
                PhoneE01E11ActionItem(action: .recordMeasurement, label: "Record measurement"),
                PhoneE01E11ActionItem(action: .completeStep, label: "Complete step"),
            ]
        )

        #expect(presentation.allowedActions(in: .home).isEmpty)
        #expect(presentation.allowedActions(in: .business).isEmpty)
    }

    @Test func shortActionsRemainWithinThePlanAllowlist() {
        #expect(
            PhoneE01E11Key.e04.allowedActions
                == [.completeStep, .recordMeasurement]
        )
        #expect(
            PhoneE01E11Key.e05.allowedActions
                == [.scanDocument, .completeStep]
        )
        #expect(
            PhoneE01E11Key.e07.allowedActions
                == [.receiveStock, .countStock, .toggleShoppingItem]
        )
    }
}

extension PhoneE01E11ScopeTests {
    @Test func stockAndShoppingScopeIsShortActionsInBothModes() {
        #expect(PhoneE01E11Key.e07.scope(in: .home) == .shortActions)
        #expect(PhoneE01E11Key.e07.scope(in: .business) == .shortActions)
    }

    @Test func stockAndShoppingPresentationKeepsTheShortActions() {
        let presentation = PhoneE01E11Presentation.stockAndShopping(
            title: "Stock and shopping",
            stockTotals: [
                PhoneE01E11Field(id: "stock.total", label: "Stock", value: "18 L"),
            ],
            shoppingItems: [
                PhoneE01E11Field(id: "shopping.1", label: "Pale malt", value: "5 kg"),
            ],
            labels: PhoneE07ActionLabels(
                receive: "Receive stock",
                count: "Count stock",
                toggle: "Toggle item"
            )
        )

        #expect(presentation.screen == .e07)
        #expect(presentation.fields.map(\.id) == ["stock.total", "shopping.1"])
        for mode in [PhoneE01E11Mode.home, .business] {
            #expect(
                presentation.allowedActions(in: mode).map(\.action)
                    == [.receiveStock, .countStock, .toggleShoppingItem]
            )
        }
    }

    @Test func stockAndShoppingHidesActionsOutsideTheAllowlist() {
        let presentation = PhoneE01E11Presentation(
            screen: .e07,
            title: "Stock and shopping",
            fields: [],
            actions: [
                PhoneE01E11ActionItem(action: .receiveStock, label: "Receive stock"),
                PhoneE01E11ActionItem(action: .runEquipmentWizard, label: "Equipment"),
                PhoneE01E11ActionItem(action: .toggleShoppingItem, label: "Toggle item"),
            ]
        )

        #expect(
            presentation.allowedActions(in: .home).map(\.action)
                == [.receiveStock, .toggleShoppingItem]
        )
    }

    @Test func homeExceptionsUseOnlyDocumentedOperations() {
        #expect(
            PhoneE01E11Key.e01.apiOperations
                == [
                    "recipe_create", "equipment_list", "style_guide_list",
                    "style_list", "batch_create",
                ]
        )
        #expect(
            PhoneE01E11Key.e10.apiOperations
                == [
                    "auth_apple_login",
                    "auth_apple_callback",
                    "auth_google_login",
                    "auth_google_callback",
                    "auth_email_start",
                    "auth_email_verify",
                    "auth_nonce_create",
                    "me_session_get",
                    "workspaces_create",
                    "invitations_accept",
                    "equipment_list",
                    "equipment_wizard",
                    "batch_create",
                ]
        )
    }

    /// Issue #1277: the equipment step follows the workspace setup on the iPhone in Home mode.
    @MainActor
    @Test func firstLaunchOffersTheEquipmentStepOnTheIPhoneInHomeMode() {
        #expect(PhoneFirstLaunchEquipmentStep.isOffered(isPad: false, mode: "home"))
        #expect(!PhoneFirstLaunchEquipmentStep.isOffered(isPad: false, mode: "business"))
        #expect(!PhoneFirstLaunchEquipmentStep.isOffered(isPad: true, mode: "home"))
    }

    @Test func everyScreenUsesKnownGeneratedApiOperations() {
        let operationIDs = Set(PhoneE01E11Key.allCases.flatMap(\.apiOperations))
        #expect(operationIDs.contains("brewdaypackage_latest"))
        #expect(operationIDs.contains("scanned_document_complete"))
        #expect(operationIDs.contains("stock_receive"))
        #expect(operationIDs.contains("settings_update"))
        #expect(operationIDs.contains("vessels_list"))
        #expect(operationIDs.contains("measurement_list"))
    }

    @Test func compactAdapterFiltersActionsAndModes() {
        let presentation = PhoneE01E11Presentation(
            screen: .e01,
            title: "Recipe wizard",
            fields: [],
            actions: [
                PhoneE01E11ActionItem(action: .startRecipeWizard, label: "Start"),
                PhoneE01E11ActionItem(action: .receiveStock, label: "Receive"),
            ]
        )

        #expect(
            presentation.allowedActions(in: .home).map(\.action)
                == [.startRecipeWizard]
        )
        #expect(presentation.allowedActions(in: .business).isEmpty)
    }

    @Test func personalSettingsDoNotExposeWorkspaceAdministration() {
        #expect(PhoneE01E11Key.e08.scope(in: .home) == .personalSettings)
        #expect(PhoneE01E11Key.e08.scope(in: .business) == .personalSettings)
        #expect(
            PhoneE01E11Key.e08.allowedActions
                == [.changeAppearance, .manageNotifications]
        )
    }

    @Test func productionBoardIsReadOnlyOnIPhone() {
        #expect(PhoneE01E11Key.e09.scope(in: .home) == .unavailable)
        #expect(PhoneE01E11Key.e09.scope(in: .business) == .readOnly)
        #expect(PhoneE01E11Key.e09.allowedActions.isEmpty)
    }

    @Test func productionBoardPresentationFiltersAllEditActions() {
        let presentation = PhoneE01E11Presentation(
            screen: .e09,
            title: "Production board",
            fields: [
                PhoneE01E11Field(id: "vessels", label: "Vessels", value: "4"),
            ],
            actions: [
                PhoneE01E11ActionItem(action: .completeStep, label: "Complete step"),
                PhoneE01E11ActionItem(action: .receiveStock, label: "Receive stock"),
            ]
        )

        #expect(presentation.allowedActions(in: .home).isEmpty)
        #expect(presentation.allowedActions(in: .business).isEmpty)
    }

    @Test func productionBoardFactoryHasNoEditAction() {
        let presentation = PhoneE01E11Presentation.productionBoard(
            title: "Production board",
            rows: [PhoneE01E11Field(id: "batches", label: "Batches", value: "2")]
        )

        #expect(presentation.screen == .e09)
        #expect(presentation.actions.isEmpty)
        #expect(presentation.allowedActions(in: .business).isEmpty)
    }
}

extension PhoneE01E11ScopeTests {
    @Test func paperScanUsesShortActionsInBothModes() {
        #expect(PhoneE01E11Key.e05.scope(in: .home) == .shortActions)
        #expect(PhoneE01E11Key.e05.scope(in: .business) == .shortActions)
    }
}
