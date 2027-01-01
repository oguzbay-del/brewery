import SwiftUI
import UIKit

struct ContentView: View {
    let store: ModulesStore
    let scanStore: ScanStore
    let batchStore: BatchScanStore
    /// Live API objects for the screens. `nil` in previews, UI test fixtures and without configuration.
    var live: AppLive?
    // Kept in scene storage, not in a layout-dependent view: a size or orientation change keeps them.
    // The state without `private` is for `ContentView+Session.swift`.
    @SceneStorage("app.selectedTab") private var tabRaw = AppTab.home.rawValue
    @SceneStorage("app.selectedModule") private var selectedModule: String?
    /// True when the role of the caller opens the field (Saha) view (#391). iPhone only.
    @State var fieldView = false
    /// True in a Business workspace. The screens of the Business modules (scope v2) need it.
    @State var businessMode = false
    /// E62 sign-in state: one store for the sign-in screen and the e-mail universal link.
    @State var signInStore: AccountAccessStore?
    /// The screen that a `gristora` link opened (Live Activity tap).
    @State var deepLink: DeepLink?
    /// True while the iPhone shows the equipment step of the first launch (E10).
    @State var showsEquipmentStep = false
    /// E64: the invitation of a `/invite` universal link.
    @State var invitation: InvitationLink?
    /// True while the scan screen of an App Intent request is over the present tab.
    @State private var showsScan = false
    /// E60: the running brew day of the "back to brew day" strip.
    @State var brewReturn = BrewReturnStore()
    /// Tells that the session ended or that another user signed in.
    let session = SessionMonitor.shared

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
        let isShared = sharedDevice != nil
        return IPadRoute.allCases.filter { route in
            store.access(for: route.moduleID) != .off && (!isShared || route.isOnSharedDevice)
                && (businessMode || route.isInHomeMode)
        }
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
        live != nil && store.phase == .noWorkspace && sharedDevice == nil
    }

    /// What a waiting scan request must know. The modules state tells if there is a session.
    private var scanGate: ScanGate {
        ScanGate(
            isPending: ScanLaunch.shared.isPending,
            isShellReady: store.phase != .idle && store.phase != .loading
                && !needsSignIn && !needsWorkspaceSetup && !showsEquipmentStep,
            isModuleOff: store.access(for: "production") == .off
        )
    }

    var body: some View {
        Group {
            if needsSignIn, let sharedDevice {
                IPadE40SharedUserView(mode: sharedDevice) {
                    tabRaw = AppTab.home.rawValue
                    signedIn()
                }
            } else if needsSignIn, let signInStore {
                SignInGateView(
                    store: signInStore,
                    text: .catalog(),
                    deviceName: UIDevice.current.name,
                    notice: session.notice,
                    onSignedIn: signedIn
                )
                .id(ObjectIdentifier(signInStore))
            } else if needsSignIn {
                // The first task makes the sign-in store. Show no screen of a user until then.
                ProgressView(UiText.text("daily.loading"))
            } else if showsEquipmentStep, let live {
                PhoneFirstLaunchEquipmentStep(
                    service: LivePhoneDeliveryService(api: live.api, workspace: live.workspace),
                    onDone: { showsEquipmentStep = false }
                )
            } else if needsWorkspaceSetup, let live {
                WorkspaceSetupView(
                    store: WorkspaceSetupStore(service: LiveWorkspaceSetupService(workspace: live.workspace)),
                    onCreated: { context in
                        showsEquipmentStep = PhoneFirstLaunchEquipmentStep.isOffered(mode: context.mode)
                        Task { await reload() }
                    }
                )
            } else {
                // Another user gets new screens with new stores.
                tabs
                    .modifier(SharedDeviceBar(mode: live?.sharedDevice))
                    .id(session.generation)
            }
        }
        .task {
            #if DEBUG
            // Screenshot UI tests open one tab or iPad route directly.
            if let tab = ProcessInfo.processInfo.environment["GRISTORA_UITEST_TAB"] { tabRaw = tab }
            #endif
            ensureSignInStore()
            // A shared device starts without a session, so there is nothing to read.
            if !session.isSignedOut { await reload() }
        }
        .onChange(of: session.isSignedOut) { _, isSignedOut in
            if isSignedOut { sessionEnded() }
        }
        .onChange(of: session.restored) { _, _ in signedIn() }
        // The e-mail sign-in link opens the app as a universal link (E62).
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
            guard let url = activity.webpageURL else { return }
            openWebLink(url)
        }
        // The app URL scheme. SwiftUI can also send a universal link here.
        .onOpenURL(perform: openURL)
        // App Intents (#391).
        .modifier(ScanCover(
            gate: scanGate,
            isShown: $showsScan,
            yields: needsSignIn || deepLink != nil || invitation != nil,
            store: scanStore,
            batch: batchStore,
            modules: store
        ))
        .modifier(DeepLinkCover(live: live, link: $deepLink))
        .modifier(InvitationCover(api: live?.api, link: $invitation, isSignedOut: needsSignIn) {
            Task { await reload() }
        })
        .modifier(SignInLinkConfirmation(
            store: signInStore,
            onConfirm: confirmSignInLink,
            onAdd: addSignInEmail
        ))
        .modifier(SharedDeviceWatch(mode: live?.sharedDevice))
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
        // E60: in the sidebar header; without a sidebar at the bottom of the tab (`tabContent`).
        .tabViewSidebarHeader {
            if isPad { BrewReturnStrip(store: brewReturn, open: openBrewDay) }
        }
        .modifier(BrewReturnPolling(
            live: live,
            store: brewReturn,
            isEnabled: !needsSignIn && store.access(for: AppTab.batches.moduleID) != .off
        ))
        .tint(DemlemeColor.tint)
        .modifier(PhoneAppearanceModifier())
        .dynamicTypeSize(.xSmall ... .accessibility5)
        .onChange(of: visibleValues) { _, values in
            if !values.contains(tabRaw) { tabRaw = AppTab.home.rawValue }
        }
    }

    private func openBrewDay(_ batchID: String) {
        deepLink = .brewDay(batchID: batchID)
    }

    private func tabContent(for tab: AppTab) -> some View {
        tabRoot(for: tab)
            .modifier(BrewReturnInset(store: brewReturn, open: openBrewDay))
    }

    /// A tab whose screen owns a `NavigationSplitView` is not wrapped in a `NavigationStack`.
    @ViewBuilder
    private func tabRoot(for tab: AppTab) -> some View {
        if tab.ownsNavigation {
            screen(for: tab)
        } else {
            NavigationStack {
                screen(for: tab)
                    .navigationTitle(
                        UpliftTypography.showsNavigationTitle(for: tab)
                            ? UiText.text(tab.titleKey)
                            : ""
                    )
                    .navigationBarTitleDisplayMode(
                        UpliftTypography.showsNavigationTitle(for: tab) ? .automatic : .inline
                    )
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
                IPadRouteDestination(route: route, live: live, onWorkspaceChanged: reload)
            }
            .frame(maxHeight: .infinity)
        }
        .background(DemlemeColor.bg.ignoresSafeArea())
    }

    @ViewBuilder
    private var settings: some View {
        if UIDevice.current.userInterfaceIdiom == .phone {
            PhoneSettingsView(
                subscription: live?.makeSubscriptionStore(),
                loadNotificationPreferences: live?.notificationPreferencesLoad,
                saveNotificationPreferences: live?.notificationPreferencesSave
            )
        } else {
            ModulesSplitView(store: store, selection: $selectedModule)
                .foregroundStyle(DemlemeColor.label)
        }
    }

    /// Home: the app wordmark and the scan screen. The tab navigation title is hidden so
    /// "Ana sayfa" / "Home" does not compete with GRISTORA. Scanning reads data only, so a
    /// read-only module needs no banner here; the screen is hidden only when the module is off.
    fileprivate var home: some View {
        VStack(spacing: 0) {
            if UpliftTypography.homeShowsWordmark {
                Text(UiText.text("shell.app_name"))
                    .font(.largeTitle.bold())
                    .multilineTextAlignment(.center)
                    .upliftTitleWrap()
                    .frame(maxWidth: .infinity)
                    .padding(.horizontal, DemlemeMetric.space4)
                    .padding(.top, DemlemeMetric.space4)
                    .foregroundStyle(DemlemeColor.label)
                    .accessibilityIdentifier(UpliftTypography.homeWordmarkAccessibilityID)
                    .accessibilityAddTraits(.isHeader)
            }
            if let live, !fieldView { AgentInboxLink(live: live, isPad: isPad) }
            if store.access(for: "production") != .off {
                ScanView(store: scanStore, batch: batchStore, modules: store)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Spacer(minLength: 0)
            }
        }
        .toolbar {
            if !isPad, !fieldView, let live {
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink {
                        PhoneMoreView(live: live)
                    } label: {
                        Label(PhoneMoreText.text("title"), systemImage: "square.grid.2x2")
                            .labelStyle(.titleAndIcon)
                    }
                    .frame(minWidth: UpliftLabels.minTap, minHeight: UpliftLabels.minTap)
                    .accessibilityLabel(PhoneMoreText.text("title"))
                    .accessibilityHint(Self.moreHint)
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

    /// Catalog has no hint key. TR/EN fallback stays in this view (#2187).
    fileprivate static var moreHint: String {
        KatalogLocale.device == .tr
            ? "Diğer iPhone ekranlarını açar."
            : "Opens the other iPhone screens."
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
