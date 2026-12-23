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
            if route.ownsNavigation {
                screen(live)
            } else {
                NavigationStack { screen(live) }
            }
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
                )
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
        default:
            IPadE32CalendarView(service: LiveIPadE32CalendarService(api: api, workspace: workspace))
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
        default:
            IPadE62Route(api: api)
        }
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

/// The E48 account deletion link of the iPad account route (`pane-ac`).
///
/// The link pushes the E48 screen inside the navigation stack that `IPadRouteDestination`
/// gives the account route. There is one deletion flow only; the link adds no second flow.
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
    private let api: APIClient

    init(api: APIClient) {
        self.api = api
        _store = State(initialValue: AccountAccessStore.live(api: api))
    }

    var body: some View {
        AccountAccessView(
            store: store,
            text: .catalog(),
            emailToken: nil,
            deviceName: nil,
            startProvider: nil,
            startPasskey: nil
        )
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink {
                    PhoneE48CompactView(makeClient: { api })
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
