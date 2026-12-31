import SwiftUI

/// The existing screen for one `IPadRoute`, with its live service.
///
/// Each service gets the shared `WorkspaceResolver` of `AppLive`. Without `AppLive`
/// (previews, UI test fixtures, no configuration) the route shows the unavailable state.
struct IPadRouteDestination: View {
    let route: IPadRoute
    let live: AppLive?
    /// Runs after a mode change (E58), so that the shell reads the modules again.
    var onWorkspaceChanged: @MainActor () async -> Void = {}

    var body: some View {
        if let live {
            Group {
                if route.ownsNavigation {
                    screen(live)
                } else {
                    NavigationStack { screen(live) }
                }
            }
            .offlineAware()
        } else {
            StateView(kind: .error, title: RecipeBatchRouteText.unavailable)
                .accessibilityIdentifier("ipad_route.unavailable")
        }
    }

    // One switch for each sidebar section keeps each switch small.
    @ViewBuilder
    private func screen(_ live: AppLive) -> some View {
        switch route.section {
        case .recipes: recipeScreen(live)
        case .production: productionScreen(live)
        case .workspace: workspaceScreen(live)
        }
    }

    @ViewBuilder
    private func recipeScreen(_ live: AppLive) -> some View {
        let api = live.api
        let workspace = live.workspace
        switch route {
        case .waterMash:
            IPadE12WaterMashView(service: LiveIPadE12WaterMashService(api: api, workspace: workspace))
        case .mashYeast:
            IPadE13Route(
                service: LiveIPadE13MashYeastService(api: api, workspace: workspace),
                starter: LiveIPadE13StarterService(api: api, workspace: workspace)
            )
        case .tools:
            IPadE16ToolsView(service: LiveIPadE16ToolsService(api: api, workspace: workspace))
        case .recipeKinds:
            IPadE33RecipeKindView(service: LiveIPadE33RecipeKindService(api: api, workspace: workspace))
        case .search:
            IPadE36SearchView(service: LiveIPadE36SearchService(api: api, workspace: workspace)) { target in
                AnyView(SearchRecordDestination(target: target, live: live, isPad: true))
            }
        case .importMatch:
            IPadE14Route(api: api, workspace: workspace)
        default:
            otherRecipeScreen(live)
        }
    }

    /// The other screens of the recipe section (E17, E27, E52, E53).
    @ViewBuilder
    private func otherRecipeScreen(_ live: AppLive) -> some View {
        let api = live.api
        let workspace = live.workspace
        switch route {
        case .customIngredient:
            IPadE52Route(api: api, workspace: workspace)
        case .waterReport:
            IPadE53Route(api: api, workspace: workspace)
        case .ingredientLibrary:
            IPadE17IngredientListView(
                editor: LiveRecipeEditorService(api: api, workspace: workspace),
                detail: LiveIPadE17IngredientDetailService(api: api, workspace: workspace)
            )
            .navigationTitle(route.title())
        default:
            IPadE27FermentationProfileView(service: LiveFermentationProfileService(api: api, workspace: workspace))
        }
    }

    @ViewBuilder
    private func productionScreen(_ live: AppLive) -> some View {
        let api = live.api
        let workspace = live.workspace
        switch route {
        case .stock:
            StockShoppingView(live: live)
        case .productionBoard:
            IPadE55Route(api: api, workspace: workspace, copy: .productionBoard)
                .toolbar { tankPlanLink(live) }
        case .today:
            IPadE19TodayView(service: LiveIPadE19TodayService(api: api, workspace: workspace))
        case .`operator`:
            IPadE55Route(api: api, workspace: workspace)
        case .inbox:
            IPadNotificationInboxRoute(service: LivePhoneE61Service(api: api, workspace: workspace))
        case .approvals:
            IPadE20ApprovalView(service: LiveIPadE20ApprovalService(api: api, workspace: workspace))
                .purchaseApprovalsLink(api: api, workspace: workspace)
        case .suppliers, .purchaseOrders, .finishedStock, .expectedDeliveries, .customers, .packagingOrders:
            tradeScreen(live)
        case .checklistTemplates, .checklistFill:
            checklistScreen(live)
        default:
            otherProductionScreen(live)
        }
    }

    /// Customers, purchasing, finished stock, deliveries and packaging orders (E65, E68, E73, E75–E77).
    @ViewBuilder
    private func tradeScreen(_ live: AppLive) -> some View {
        let api = live.api
        let workspace = live.workspace
        switch route {
        case .customers:
            CustomersView(service: LiveCustomerService(api: api, workspace: workspace)) {
                (try? await workspace.context())?.permissions ?? []
            }
        case .suppliers:
            SuppliersView(service: LivePurchasingService(api: api, workspace: workspace), canEdit: true)
        case .purchaseOrders:
            PurchaseOrdersView(service: LivePurchasingService(api: api, workspace: workspace), canEdit: true)
        case .packagingOrders:
            PackagingOrdersView(service: LivePackagingService(api: api, workspace: workspace)) {
                (try? await workspace.context())?.permissions ?? []
            }
        case .finishedStock:
            FinishedStockView(
                service: LiveFinishedStockService(api: api, workspace: workspace), allowsScan: true
            ) {
                (try? await workspace.context())?.permissions ?? []
            }
        default:
            ExpectedDeliveriesView(service: LiveGoodsReceiptService(api: api, workspace: workspace)) {
                (try? await workspace.context())?.permissions ?? []
            }
        }
    }

    /// The remaining production screens (E25–E26, E31–E32, E39, E45, E56).
    @ViewBuilder
    private func otherProductionScreen(_ live: AppLive) -> some View {
        let api = live.api
        let workspace = live.workspace
        switch route {
        case .yeast:
            IPadE25YeastView(
                store: IPadE25YeastStore(service: LiveYeastHarvestService(api: api, workspace: workspace)),
                loadBatches: BatchOption.loader(api: api, workspace: workspace)
            )
        case .reports:
            IPadE26ReportsView(service: LiveIPadE26ReportsService(api: api, workspace: workspace))
                .toolbar { batchCostLink(live) }
        case .receiving:
            IPadE31ReceivingView(service: LiveIPadE31ReceivingService(api: api, workspace: workspace))
        case .vesselMove:
            IPadE39VesselMoveView(service: LiveIPadE39VesselMoveService(api: api, workspace: workspace))
        case .deviations, .tanks, .labelInfo, .lotTrace, .cipPackaging, .todayLayout, .tankRound:
            recordScreen(live)
        default:
            IPadE32CalendarView(service: LiveIPadE32CalendarService(api: api, workspace: workspace))
        }
    }

    /// The tank plan of the production board. The server checks the permission.
    private func tankPlanLink(_ live: AppLive) -> some ToolbarContent {
        ToolbarItem(placement: .primaryAction) {
            NavigationLink(RecordText.text("tank_plan.title")) {
                TankPlanView(service: LiveTankPlanService(api: live.api, workspace: live.workspace))
            }
            .accessibilityIdentifier("e09.plan.open")
        }
    }

    /// The batch cost report (`cost.view`).
    private func batchCostLink(_ live: AppLive) -> some ToolbarContent {
        ToolbarItem(placement: .primaryAction) {
            NavigationLink(RecordText.text("batch_cost.title")) {
                BatchCostView(service: LiveBatchCostService(api: live.api, workspace: live.workspace))
            }
            .accessibilityIdentifier("e26.cost.open")
        }
    }

    /// The record screens of the production section (E22, E43–E45, E49, E50, E56).
    @ViewBuilder
    private func recordScreen(_ live: AppLive) -> some View {
        let api = live.api
        let workspace = live.workspace
        switch route {
        case .deviations:
            QualityDeviationListView(service: LiveQualityDeviationService(api: api, workspace: workspace))
        case .labelInfo:
            LabelInformationScreen(
                key: .e44,
                service: LiveScanResolveService(api: api, workspace: workspace)
            )
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    NavigationLink(RecordText.text("label_sheet.title")) {
                        LabelSheetView(service: LiveLabelSheetService(api: api, workspace: workspace))
                    }
                    .accessibilityIdentifier("e44.sheet.open")
                }
            }
        case .cipPackaging:
            IPadE22CipPackagingView(service: LiveIPadE22CipPackagingService(api: api, workspace: workspace))
        case .todayLayout:
            IPadE56Route(api: api, workspace: workspace)
        case .tankRound:
            DailyTankRoundScreen(service: LiveDailyTankRoundService(api: api, workspace: workspace))
        case .lotTrace:
            LotTraceabilityScreen(service: LiveLotTraceabilityService(api: api, workspace: workspace))
        default:
            TankListView(
                service: LiveTankDetailService(api: api, workspace: workspace),
                creator: LiveVesselCreateService(api: api, workspace: workspace),
                editor: .vessels(api: api, workspace: workspace)
            )
        }
    }

    /// The delivery and record screens of the workspace section (E35, E42, E54, E57, E59, Settings > Data).
    @ViewBuilder
    private func deliveryScreen(_ live: AppLive) -> some View {
        let api = live.api
        let workspace = live.workspace
        switch route {
        case .notificationRouting:
            NotificationRoutingScreen(service: LiveNotificationRoutingService(api: api, workspace: workspace))
        case .auditLog:
            AuditRecordScreen(service: LiveAuditLogService(api: api, workspace: workspace))
        case .calibration:
            IPadE54Route(api: api, workspace: workspace)
        case .data:
            RecentlyDeletedView(service: LiveRecentlyDeletedService(api: api, workspace: workspace))
        case .subscription:
            IPadE35SubscriptionView(store: live.makeSubscriptionStore())
        case .sharedDevice:
            IPadE40Route(live: live)
        case .workspaceMode:
            ModeSeparationView(
                store: ModeSeparationStore(service: LiveModeSeparationService(api: api, workspace: workspace)),
                onChanged: onWorkspaceChanged
            )
        default:
            IPadE59Route(api: api, workspace: workspace)
        }
    }

    @ViewBuilder
    private func workspaceScreen(_ live: AppLive) -> some View {
        let api = live.api
        let workspace = live.workspace
        switch route {
        case .tradeCards:
            IPadTradeScreen(service: LiveTradeCardsService(api: api, workspace: workspace)) {
                (try? await workspace.context())?.permissions ?? []
            }
        case .alertRules:
            IPadE28AlertRulesView(service: LiveAlertRulesService(api: api, workspace: workspace))
        case .equipment:
            EquipmentProfilesView(
                service: LiveEquipmentProfilesService(api: api, workspace: workspace),
                editor: .equipment(api: api, workspace: workspace),
                wizard: LiveIPadE29EquipmentWizardService(api: api, workspace: workspace)
            )
        case .devices:
            IPadE30DevicesView(
                listService: LiveDeviceListService(api: api, workspace: workspace),
                createService: LiveDeviceCreateService(api: api, workspace: workspace),
                deleteService: LiveDeviceDeleteService(api: api, workspace: workspace),
                pairing: LiveDevicePairingService(api: api, workspace: workspace)
            )
        case .invitations:
            IPadE41InvitationView(service: LiveIPadE41InvitationService(api: api, workspace: workspace))
        case .support:
            IPadE63Route(api: api, workspace: workspace)
        case .connectedApps:
            IPadE08Route(api: api)
        case .preferences:
            IPadE08PreferencesView(
                service: LiveIPadE08SettingsService(api: api, workspace: workspace),
                loadNotificationPreferences: live.notificationPreferencesLoad,
                saveNotificationPreferences: live.notificationPreferencesSave,
                calculation: LiveCalculationSettingsService(api: api, workspace: workspace)
            )
        case .notificationRouting, .packageDefinitions, .auditLog, .data, .calibration, .subscription, .sharedDevice,
             .workspaceMode:
            deliveryScreen(live)
        default:
            IPadE62Route(api: api)
        }
    }
}

extension IPadRouteDestination {
    /// The checklist screens (E88, E89).
    @ViewBuilder
    fileprivate func checklistScreen(_ live: AppLive) -> some View {
        let workspace = live.workspace
        let permissions: @Sendable () async -> Set<String> = {
            (try? await workspace.context())?.permissions ?? []
        }
        if route == .checklistFill {
            ChecklistFillView(
                service: LiveChecklistFillService(api: live.api, workspace: workspace), permissions: permissions
            )
        } else {
            ChecklistTemplatesView(
                service: LiveChecklistTemplateService(api: live.api, workspace: workspace), permissions: permissions
            )
        }
    }
}

/// E52 (`pane-ci`): a new workspace ingredient. The analysis fields follow the selected kind.
private struct IPadE52Route: View {
    @State private var store: CustomIngredientStore

    init(api: APIClient, workspace: WorkspaceResolver) {
        let draft = CustomIngredientDraft(
            kind: .fermentable,
            name: "",
            manufacturer: "",
            origin: "",
            notes: "",
            detail: LiveCustomIngredientService.detailFields(for: .fermentable)
        )
        let service = LiveCustomIngredientService(api: api, workspace: workspace)
        _store = State(initialValue: CustomIngredientStore(draft: draft, canWrite: true, service: service))
    }

    var body: some View {
        CustomIngredientScreen(store: store, copy: .init())
            .onChange(of: store.draft.kind) { _, kind in
                store.draft.detail = LiveCustomIngredientService.detailFields(for: kind)
            }
    }
}

/// E40 (`pane-us`): shared device mode. The app makes the mode on the iPad only.
private struct IPadE40Route: View {
    let live: AppLive

    var body: some View {
        if let mode = live.sharedDevice {
            SharedDeviceSettingsView(api: live.api, workspace: live.workspace, mode: mode)
        } else {
            StateView(kind: .error, title: RecipeBatchRouteText.unavailable)
        }
    }
}

/// E59 (`pane-kp`): package types and new containers. The screen does not load by itself.
private struct IPadE59Route: View {
    @State private var store: PackageDefinitionsStore

    init(api: APIClient, workspace: WorkspaceResolver) {
        let service = LivePackageDefinitionsService(api: api, workspace: workspace)
        _store = State(initialValue: PackageDefinitionsStore(service: service))
    }

    var body: some View {
        PackageDefinitionsScreen(store: store, canWrite: true)
            .task { await store.load() }
    }
}

/// E13 takes its stores as plain properties, so this route keeps them in state. The starter panel
/// is at the side of the mash profiles, or below them on a narrow screen.
private struct IPadE13Route: View {
    @State private var store: IPadE13MashYeastStore
    @State private var starterStore: IPadE13StarterStore

    init(service: any IPadE13MashYeastService, starter: any IPadE13StarterService) {
        _store = State(initialValue: IPadE13MashYeastStore(service: service))
        _starterStore = State(initialValue: IPadE13StarterStore(service: starter))
    }

    var body: some View {
        GeometryReader { proxy in
            let isWide = proxy.size.width >= 700
            let layout = isWide ? AnyLayout(HStackLayout(spacing: 0)) : AnyLayout(VStackLayout(spacing: 0))
            layout {
                IPadE13MashYeastView(store: store)
                IPadE13StarterView(store: starterStore)
                    .frame(maxWidth: isWide ? 360 : .infinity)
            }
        }
        .background(DemlemeColor.bg)
    }
}

/// E08 (`pane-st`): the caller's MCP and open API connections, with the live service.
/// The store lives in state so a view update does not create a new store.
private struct IPadE08Route: View {
    @State private var store: ConnectedAppsStore

    init(api: APIClient) {
        let service = LiveConnectedAppsService(api: api)
        _store = State(initialValue: ConnectedAppsStore(service: service))
    }

    var body: some View {
        ConnectedAppsView(store: store)
    }
}

/// E62 (`pane-sec`): sign-in methods, passkeys and sessions with the live account services.
/// The E48 account deletion link of the iPad account route (`pane-ac`).
///
/// The link pushes `AccountDeletionView` inside the navigation stack that
/// `IPadRouteDestination` gives the account route. There is one deletion flow only.
enum IPadAccountDeletionLink {
    /// The screen key of the E48 screen.
    static let screenKey = "E48"
    /// The accessibility identifier of the link.
    static let identifier = "ipad.account.deletion"
    /// The catalog key of the link title, in the `ui` map of each locale.
    static let catalogKey = "account.delete"
    /// The Turkish title, used when the catalog has no text for the key.
    static let titleTR = "Hesabı sil"
    /// The English title, used when the catalog has no text for the key.
    static let titleEN = "Delete account"
    /// The SF Symbol of the link.
    static let systemImage = "trash"

    /// The link title for *locale*: the catalog text, or the fallback of that language.
    static func title(locale: KatalogLocale = .device) -> String {
        UiText.text(
            "account.delete",
            locale: locale,
            fallback: locale == .tr ? titleTR : titleEN
        )
    }
}

/// E62 (`pane-sec`): sign-in methods, passkeys and sessions, with the E48 account
/// deletion entry (`pane-ac`), through the live account services.
private struct IPadE62Route: View {
    let api: APIClient

    var body: some View {
        AccountLinkingScreen(api: api)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink {
                        AccountDeletionView(store: .live(api: api))
                    } label: {
                        Label(
                            IPadAccountDeletionLink.title(),
                            systemImage: IPadAccountDeletionLink.systemImage
                        )
                    }
                    .accessibilityIdentifier(IPadAccountDeletionLink.identifier)
                }
            }
    }
}

/// E63 (`pane-yd`): support requests and support access with the live services.
private struct IPadE63Route: View {
    @State private var store: SupportStore
    @State private var access: SupportAccessStore

    init(api: APIClient, workspace: WorkspaceResolver) {
        _store = State(initialValue: SupportStore(service: LiveSupportService(api: api, workspace: workspace)))
        _access = State(
            initialValue: SupportAccessStore(service: LiveSupportAccessService(api: api, workspace: workspace))
        )
    }

    var body: some View {
        SupportView(store: store, text: .app(), access: access)
    }
}

/// E55 (`pane-op`): reads the workspace id, then shows the live operator board.
/// The board needs an id and makes no request of its own before that.
/// E09 (`pane-pr`) shows the same tank board on the iPad and the iPhone.
struct IPadE55Route: View {
    let api: APIClient
    let workspace: WorkspaceResolver
    /// E09 sets the production board copy. E55 keeps the operator view copy.
    var copy = OperatorView.Copy()

    @State private var workspaceID: String?
    @State private var didResolve = false

    var body: some View {
        Group {
            if let workspaceID {
                LiveOperatorBoardScreen(api: api, workspaceID: workspaceID, operatorName: "", copy: copy)
            } else if didResolve {
                StateView(kind: .error, title: RecipeBatchRouteText.unavailable)
                    .accessibilityIdentifier("ipad_route.e55.unavailable")
            } else {
                ProgressView(UiText.text("daily.loading"))
                    .accessibilityIdentifier("ipad_route.e55.loading")
            }
        }
        .task {
            workspaceID = try? await workspace.workspaceID()
            didResolve = true
        }
    }
}
