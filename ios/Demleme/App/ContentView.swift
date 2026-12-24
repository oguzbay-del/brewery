import SwiftUI
import UIKit

struct ContentView: View {
    let store: ModulesStore
    let scanStore: ScanStore
    let batchStore: BatchScanStore
    /// Live API objects for the screens. `nil` in previews, UI test fixtures and without configuration.
    var live: AppLive?
    // Kept in scene storage, not in a layout-dependent view: a size or orientation change keeps them.
    @SceneStorage("app.selectedTab") private var tabRaw = AppTab.home.rawValue
    @SceneStorage("app.selectedModule") private var selectedModule: String?
    /// True when the role of the caller opens the field (Saha) view (#391). iPhone only.
    @State private var fieldView = false
    /// E62 sign-in state: one store for the sign-in screen and the e-mail universal link.
    @State private var signInStore: AccountAccessStore?
    /// The screen that a `gristora` link opened (Live Activity tap).
    @State private var deepLink: DeepLink?
    /// True while the iPhone shows the equipment step of the first launch (E10).
    @State private var showsEquipmentStep = false
    /// E64: the invitation of a `/invite` universal link.
    @State private var invitation: InvitationLink?
    /// True while the server reads a sign-in link, so that one link is not sent twice.
    @State private var isVerifyingLink = false

    private var isPad: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    /// The selected tab or iPad route value. An unknown or hidden value selects Home.
    private var selection: Binding<String> {
        Binding(
            get: { visibleValues.contains(tabRaw) ? tabRaw : AppTab.home.rawValue },
            set: { tabRaw = $0 }
        )
    }

    /// Tabs whose module is off are not shown. While the state loads or when it cannot be
    /// loaded, nothing is hidden: the server still enforces the module state.
    private var visibleTabs: [AppTab] {
        AppTab.allCases.filter { tab in
            tab.isVisible(for: store.access(for: tab.moduleID)) && (isPad || !fieldView || tab.isInFieldView)
        }
    }

    /// iPad sidebar routes (#803) with the same module rule. The iPhone shows none of them
    /// (plan › iPhone kapsamı); this is a user interface rule, not a permission check.
    private var visibleRoutes: [IPadRoute] {
        guard isPad else { return [] }
        return IPadRoute.allCases.filter { store.access(for: $0.moduleID) != .off }
    }

    /// Reads the role landing screen once. A failed read keeps the full tab set.
    private func loadFieldView() async {
        guard !isPad, let live else { return }
        let context = try? await live.workspace.context()
        fieldView = context?.opensFieldView ?? false
    }

    /// Sidebar sections that have at least one visible route.
    private var routeSections: [IPadRouteSection] {
        IPadRouteSection.allCases.filter { section in visibleRoutes.contains { $0.section == section } }
    }

    private var visibleValues: [String] {
        visibleTabs.map(\.rawValue) + visibleRoutes.map(\.tabValue)
    }

    /// True when the signed-in user has no workspace yet (T3.7). Fixtures and previews never show it.
    private var needsWorkspaceSetup: Bool {
        live != nil && store.phase == .noWorkspace
    }

    /// True when the server answered 401: the app asks for a sign-in (plan › Kimlik ve giriş).
    /// Fixtures and previews never show it.
    private var needsSignIn: Bool {
        live != nil && store.phase == .signInRequired
    }

    var body: some View {
        Group {
            if needsSignIn, let signInStore {
                SignInGateView(
                    store: signInStore,
                    text: .catalog(),
                    deviceName: UIDevice.current.name,
                    onSignedIn: signedIn
                )
            } else if showsEquipmentStep, let live {
                PhoneFirstLaunchEquipmentStep(
                    service: LivePhoneDeliveryService(api: live.api, workspace: live.workspace),
                    onDone: { showsEquipmentStep = false }
                )
            } else if needsWorkspaceSetup, let live {
                WorkspaceSetupView(
                    store: WorkspaceSetupStore(service: LiveWorkspaceSetupService(workspace: live.workspace)),
                    onCreated: { context in
                        showsEquipmentStep = PhoneFirstLaunchEquipmentStep.isOffered(
                            isPad: isPad,
                            mode: context.mode
                        )
                        Task {
                            await store.load()
                            await loadFieldView()
                        }
                    }
                )
            } else {
                tabs
            }
        }
        .task {
            _ = ensureSignInStore()
            await store.load()
            await loadFieldView()
        }
        // The e-mail sign-in link opens the app as a universal link (E62).
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
            guard let url = activity.webpageURL else { return }
            openWebLink(url)
        }
        // The app URL scheme. SwiftUI can also send a universal link here.
        .onOpenURL(perform: openURL)
        .modifier(DeepLinkCover(live: live, link: $deepLink))
        .modifier(InvitationCover(api: live?.api, link: $invitation, isSignedOut: needsSignIn, onAccepted: signedIn))
    }

    /// An unknown URL does nothing.
    private func openURL(_ url: URL) {
        guard let link = DeepLink(url: url) else {
            openWebLink(url)
            return
        }
        if !BrewDayPresence.isOpen(link) { deepLink = link }
    }

    /// The sign-in store, made on first use. It needs the live API. Call it from an event
    /// handler or a task, not from `body`.
    private func ensureSignInStore() -> AccountAccessStore? {
        if let signInStore { return signInStore }
        guard let live else { return nil }
        let made = AccountAccessStore(service: LiveAccountAccessService(api: live.api))
        signInStore = made
        return made
    }

    /// Sends the token of an e-mail sign-in link to the server. Other URLs are ignored.
    private func openSignInLink(_ url: URL) {
        guard !isVerifyingLink,
              let token = SignInLink.emailToken(from: url, domain: SignInLink.domain()),
              let signInStore = ensureSignInStore()
        else { return }
        isVerifyingLink = true
        Task {
            defer { isVerifyingLink = false }
            if await signInStore.verifyOpenedLink(token: token, deviceName: UIDevice.current.name),
               !needsSignIn {
                // Signed in again while the app was open: read the new user's state.
                signedIn()
            }
        }
    }

    /// The server gave a session: read the modules and the role again.
    private func signedIn() {
        Task {
            await store.load()
            await loadFieldView()
        }
    }

    private var tabs: some View {
        TabView(selection: selection) {
            ForEach(visibleTabs) { tab in
                Tab(value: tab.rawValue) {
                    tabContent(for: tab)
                } label: {
                    Label(UiText.text(tab.titleKey), systemImage: tab.systemImage)
                        .accessibilityIdentifier("shell.tab.\(tab.rawValue)")
                }
            }
            ForEach(routeSections) { section in
                TabSection(section.title) {
                    ForEach(visibleRoutes.filter { $0.section == section }) { route in
                        Tab(value: route.tabValue) {
                            routeContent(route)
                        } label: {
                            Label(route.title(), systemImage: route.systemImage)
                                .accessibilityIdentifier("shell.route.\(route.rawValue)")
                        }
                    }
                }
            }
        }
        .tabViewStyle(.sidebarAdaptable)
        .tint(DemlemeColor.tint)
        .modifier(PhoneAppearanceModifier())
        .dynamicTypeSize(.xSmall ... .accessibility5)
        .onChange(of: visibleValues) { _, values in
            if !values.contains(tabRaw) { tabRaw = AppTab.home.rawValue }
        }
    }

    /// A tab whose screen owns a `NavigationSplitView` is not wrapped in a `NavigationStack`.
    @ViewBuilder
    private func tabContent(for tab: AppTab) -> some View {
        if tab.ownsNavigation {
            screen(for: tab)
        } else {
            NavigationStack {
                screen(for: tab)
                    .navigationTitle(UiText.text(tab.titleKey))
            }
        }
    }

    /// Home: the app name and the scan screen. Scanning reads data only, so a read-only
    /// module needs no banner here; the screen is hidden only when the module is off.
    private var home: some View {
        VStack(spacing: 0) {
            Text(UiText.text("shell.app_name"))
                .font(.largeTitle.bold())
                .foregroundStyle(DemlemeColor.label)
                .accessibilityIdentifier("app.title")
            if store.access(for: "production") != .off {
                ScanView(store: scanStore, batch: batchStore, modules: store)
            }
        }
        .toolbar {
            if !isPad, !fieldView, let live {
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink {
                        PhoneMoreView(live: live)
                    } label: {
                        Label(PhoneMoreText.text("title"), systemImage: "square.grid.2x2")
                    }
                    .accessibilityIdentifier("shell.phone_more")
                }
                if store.access(for: AppTab.batches.moduleID) != .off {
                    ToolbarItem(placement: .topBarLeading) {
                        PhoneQuickBatchLink(live: live)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func screen(for tab: AppTab) -> some View {
        VStack(spacing: 0) {
            ModuleNoticeView(store: store)
            ModuleGate(moduleID: tab.moduleID, store: store) {
                switch tab {
                case .home:
                    home
                case .settings:
                    settings
                case .containers:
                    containers
                case .recipes:
                    RecipeBatchRoute(live: live, kind: .recipes)
                        .offlineAware(enabled: live != nil && isPad)
                case .batches:
                    RecipeBatchRoute(live: live, kind: .batches)
                }
            }
            .frame(maxHeight: .infinity)
        }
        .background(DemlemeColor.bg.ignoresSafeArea())
    }
}

extension ContentView {
    /// Kegs: the iPad shows E23 (`pane-keg`) with the live keg service. The iPhone shows the keg
    /// batch scan of the field view (E24 `pane-sh`, concept "Saha › fıçı tarandı"): the keg list,
    /// creation and label printing are not on the iPhone (plan › iPhone kapsamı). Without a live
    /// API (UI test fixtures) the batch scan uses the fixture scan service.
    @ViewBuilder
    private var containers: some View {
        if isPad, let live {
            IPadE23ContainerView(
                store: IPadE23ContainerStore(service: LiveKegService(api: live.api, workspace: live.workspace))
            )
            .offlineAware()
        } else {
            ScrollView {
                BatchScanView(store: batchStore, modules: store)
                    .padding(DemlemeMetric.space4)
            }
        }
    }

    /// One iPad route with the same module notice and gate as the tabs.
    private func routeContent(_ route: IPadRoute) -> some View {
        VStack(spacing: 0) {
            ModuleNoticeView(store: store)
            ModuleGate(moduleID: route.moduleID, store: store) {
                IPadRouteDestination(route: route, live: live)
            }
            .frame(maxHeight: .infinity)
        }
        .background(DemlemeColor.bg.ignoresSafeArea())
    }

    @ViewBuilder
    private var settings: some View {
        if UIDevice.current.userInterfaceIdiom == .phone {
            PhoneSettingsView(
                loadSubscription: live?.subscriptionLoad ?? PhoneSubscriptionLoader.unconfigured,
                loadNotificationPreferences: live?.notificationPreferencesLoad,
                saveNotificationPreferences: live?.notificationPreferencesSave
            )
        } else {
            ModulesSplitView(store: store, selection: $selectedModule)
                .foregroundStyle(DemlemeColor.label)
        }
    }

    /// A universal link of a server mail: an invitation (E64) or an e-mail sign-in (E62).
    private func openWebLink(_ url: URL) {
        if let link = InvitationLink(url: url, domain: SignInLink.domain()) {
            invitation = link
        } else {
            openSignInLink(url)
        }
    }
}

#Preview {
    let error = APIConfiguration.ConfigurationError.missingBaseURL
    return ContentView(
        store: ModulesStore(service: UnavailableModulesService(error: error)),
        scanStore: ScanStore(service: UnavailableScanService(error: error)),
        batchStore: BatchScanStore(service: UnavailableScanService(error: error))
    )
}
