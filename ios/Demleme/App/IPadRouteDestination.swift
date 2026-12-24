import SwiftUI

/// The existing screen for one `IPadRoute`, with its live service.
///
/// Each service gets the shared `WorkspaceResolver` of `AppLive`. Without `AppLive`
/// (previews, UI test fixtures, no configuration) the route shows the unavailable state.
struct IPadRouteDestination: View {
    let route: IPadRoute
    let live: AppLive?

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
            ContentUnavailableView(RecipeBatchRouteText.unavailable, systemImage: "icloud.slash")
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
        case .brewing:
            IPadE01E10View(
                service: LiveIPadE01E10Service(api: api, workspace: workspace),
                templateFlow: RecipeTemplateFlow(
                    templates: LiveRecipeTemplateService(api: api, workspace: workspace),
                    editor: LiveRecipeEditorService(api: api, workspace: workspace)
                ),
                live: live
            )
        case .waterMash:
            IPadE12WaterMashView(service: LiveIPadE12WaterMashService(api: api, workspace: workspace))
        case .mashYeast:
            IPadE13Route(service: LiveIPadE13MashYeastService(api: api, workspace: workspace))
        case .tools:
            IPadE16ToolsView(service: LiveIPadE16ToolsService(api: api, workspace: workspace))
        case .recipeKinds:
            IPadE33RecipeKindView(service: LiveIPadE33RecipeKindService(api: api, workspace: workspace))
        case .search:
            IPadE36SearchView(service: LiveIPadE36SearchService(api: api, workspace: workspace))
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
        case .today:
            IPadE19TodayView(service: LiveIPadE19TodayService(api: api, workspace: workspace))
        case .`operator`:
            IPadE55Route(api: api, workspace: workspace)
        case .inbox:
            IPadNotificationInboxRoute(service: LivePhoneE61Service(api: api, workspace: workspace))
        case .approvals:
            IPadE20ApprovalView(service: LiveIPadE20ApprovalService(api: api, workspace: workspace))
        case .yeast:
            IPadE25YeastView(store: IPadE25YeastStore(service: LiveYeastHarvestService(api: api, workspace: workspace)))
        case .reports:
            IPadE26ReportsView(service: LiveIPadE26ReportsService(api: api, workspace: workspace))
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
        case .cipPackaging:
            IPadE22CipPackagingView(service: LiveIPadE22CipPackagingService(api: api, workspace: workspace))
        case .todayLayout:
            IPadE56Route(api: api, workspace: workspace)
        case .tankRound:
            DailyTankRoundScreen(service: LiveDailyTankRoundService(api: api, workspace: workspace))
        case .lotTrace:
            LotTraceabilityScreen(service: LiveLotTraceabilityService(api: api, workspace: workspace))
        default:
            TankListView(service: LiveTankDetailService(api: api, workspace: workspace))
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
            IPadE35SubscriptionView(load: live.subscriptionLoad)
        default:
            IPadE59Route(api: api, workspace: workspace)
        }
    }

    @ViewBuilder
    private func workspaceScreen(_ live: AppLive) -> some View {
        let api = live.api
        let workspace = live.workspace
        switch route {
        case .alertRules:
            IPadE28AlertRulesView(service: LiveAlertRulesService(api: api, workspace: workspace))
        case .equipment:
            IPadE29EquipmentWizardView(service: LiveIPadE29EquipmentWizardService(api: api, workspace: workspace))
        case .devices:
            IPadE30DevicesView(
                listService: LiveDeviceListService(api: api, workspace: workspace),
                createService: LiveDeviceCreateService(api: api, workspace: workspace),
                deleteService: LiveDeviceDeleteService(api: api, workspace: workspace)
            )
        case .invitations:
            IPadE41InvitationView(service: LiveIPadE41InvitationService(api: api, workspace: workspace))
        case .support:
            IPadE63Route(api: api, workspace: workspace)
        case .connectedApps:
            IPadE08Route(api: api)
        case .notificationRouting, .packageDefinitions, .auditLog, .data, .calibration, .subscription:
            deliveryScreen(live)
        default:
            IPadE62Route(api: api)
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

/// E13 takes its store as a plain property, so this route keeps the store in state.
private struct IPadE13Route: View {
    @State private var store: IPadE13MashYeastStore

    init(service: any IPadE13MashYeastService) {
        _store = State(initialValue: IPadE13MashYeastStore(service: service))
    }

    var body: some View {
        IPadE13MashYeastView(store: store)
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
    @State private var store: AccountAccessStore
    @State private var ceremonies: SystemSignInCeremonies
    private let api: APIClient

    init(api: APIClient) {
        self.api = api
        _store = State(initialValue: AccountAccessStore.live(api: api))
        _ceremonies = State(initialValue: SystemSignInCeremonies())
    }

    var body: some View {
        AccountAccessView(
            store: store,
            text: .catalog(),
            emailToken: nil,
            deviceName: nil,
            startProvider: { provider in
                Task { await store.linkProvider(provider, ceremonies: ceremonies) }
            },
            startPasskey: {
                Task { await store.addPasskey(ceremonies: ceremonies, name: UIDevice.current.name) }
            },
            removePasskey: { passkey in
                Task { await store.removePasskey(passkey, ceremonies: ceremonies) }
            },
            // The app has no Google sign-in (no client id, no SDK), so it offers no Google link.
            providers: [.apple]
        )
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
                ContentUnavailableView(RecipeBatchRouteText.unavailable, systemImage: "icloud.slash")
                    .accessibilityIdentifier("ipad_route.e55.unavailable")
            } else {
                ProgressView()
                    .accessibilityIdentifier("ipad_route.e55.loading")
            }
        }
        .task {
            workspaceID = try? await workspace.workspaceID()
            didResolve = true
        }
    }
}
