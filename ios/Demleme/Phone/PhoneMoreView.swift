import SwiftUI

/// The iPhone screens that are not tabs (plan › iPhone kapsamı): read-only recipe sub-screens,
/// the ingredient library, the calendar list, search, Today and the read-only production lists,
/// the notification inbox and the account. Each row opens a screen with its live service.
/// Design, planning and management screens stay on the iPad and the web. Device pairing (E30) is
/// in the list and asks for a confirmation. The equipment wizard (E29) is in the list in a Home
/// workspace; it checks each answer and asks for a confirmation. Goods receipt (E31) is not here:
/// its form needs input checks and a confirmation step first.
struct PhoneMoreView: View {
    let live: AppLive
    /// Mode of the current workspace; `nil` until the session is read.
    @State private var workspaceMode: String?
    /// The half-finished equipment wizard (E60).
    @State private var equipmentDraft: PhoneEquipmentWizardDraft?

    /// The equipment wizard is on the iPhone in Home mode only. This is a user interface
    /// rule; the server checks the permission.
    static func offersEquipmentWizard(mode: String?) -> Bool {
        mode == "home"
    }

    var body: some View {
        List {
            resumeSection
            Section(PhoneMoreText.text("section_recipe")) {
                link(.e12, systemImage: "drop") {
                    PhoneE12CompactView(loader: LivePhoneE12Loader(api: live.api, workspace: live.workspace))
                }
                link(.e13, systemImage: "thermometer.medium") {
                    PhoneE13CompactView(provider: LivePhoneE13Provider(client: live.api))
                }
                link(.e16, systemImage: "function") {
                    PhoneE16ToolsView(api: live.api, workspace: live.workspace)
                }
                link(.e17, systemImage: "leaf") {
                    PhoneE17CompactView(
                        loader: LivePhoneE17Loader(api: live.api, workspace: live.workspace)
                    )
                }
                link(.e27, systemImage: "chart.xyaxis.line") { delivery(.e27) }
                link(.e33, systemImage: "wineglass") { delivery(.e33) }
            }
            Section(PhoneMoreText.text("section_plan")) {
                link(.e32, systemImage: "calendar") {
                    delivery(.e32, request: PhoneMoreText.calendarRequest(from: Date()))
                }
                link(.e36, systemImage: "magnifyingglass") { delivery(.e36) }
                if Self.offersEquipmentWizard(mode: workspaceMode) {
                    link(.e29, systemImage: "wrench.and.screwdriver") { equipmentWizard }
                }
            }
            PhoneDailyScreensSection(live: live)
            if workspaceMode == "business" {
                PhonePurchasingSection(live: live)
                PhoneTradeSection(live: live)
                PhoneChecklistSection(live: live)
            }
            Section(PhoneMoreText.text("section_production")) {
                link(.e19, systemImage: "sun.max") {
                    let loader = LivePhoneE19Loader(api: live.api, workspace: live.workspace)
                    PhoneLiveCompactDestination(screen: .e19, loader: loader, completer: loader)
                }
                link(.e20, systemImage: "checkmark.seal") {
                    PhoneLiveCompactDestination(
                        screen: .e20,
                        loader: LivePhoneE20Loader(
                            service: LiveIPadE20ApprovalService(
                                api: live.api,
                                workspace: live.workspace
                            )
                        )
                    )
                }
                link(.e22, systemImage: "drop.triangle") {
                    PhoneCipScreen(live: live)
                }
                link(.e49, systemImage: "cylinder") {
                    LivePhoneE49Screen(loader: LivePhoneE49Loader(api: live.api, workspace: live.workspace))
                }
                link(.e50, systemImage: "point.3.connected.trianglepath.dotted") {
                    PhoneE50Screen(loader: LivePhoneE50Loader(api: live.api, workspace: live.workspace))
                }
                link(.e30, systemImage: "sensor") {
                    PhoneDevicePairingDestination(
                        service: LivePhoneDeliveryService(api: live.api, workspace: live.workspace)
                    )
                }
                link(.e26, systemImage: "chart.bar") {
                    PhoneE26ReportsView(
                        service: LiveIPadE26ReportsService(api: live.api, workspace: live.workspace)
                    )
                }
                link(.e25, systemImage: "allergens") {
                    PhoneLiveCompactDestination(
                        screen: .e25,
                        loader: LivePhoneE25Loader(
                            service: LiveYeastHarvestService(
                                api: live.api,
                                workspace: live.workspace
                            )
                        )
                    )
                }
            }
            Section(PhoneMoreText.text("section_inbox")) {
                link(.e61, systemImage: "bell") {
                    PhoneLiveNotificationsDestination(
                        service: LivePhoneE61Service(
                            api: live.api,
                            workspace: live.workspace
                        )
                    )
                }
            }
            Section(PhoneMoreText.text("section_account")) {
                link(.e63, systemImage: "questionmark.circle") {
                    PhoneSupportDestination(
                        service: LiveSupportService(api: live.api, workspace: live.workspace),
                        access: LiveSupportAccessService(api: live.api, workspace: live.workspace)
                    )
                }
                link(.e62, systemImage: "person.badge.key") {
                    AccountLinkingScreen(api: live.api, sections: AccountLinkingScreen.phoneSections)
                }
                link(.e48, systemImage: "person.crop.circle") {
                    PhoneE48CompactView(makeClient: { live.api })
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(PhoneMoreText.text("title"))
        .accessibilityIdentifier("phone.more.screen")
        .task { workspaceMode = try? await live.workspace.context()?.mode }
        .onAppear { equipmentDraft = PhoneEquipmentDraftStore().load() }
    }

    private var equipmentWizard: some View {
        PhoneEquipmentWizardDestination(
            service: LivePhoneDeliveryService(api: live.api, workspace: live.workspace)
        )
    }

    /// E60: the "Devam et" card of a half-finished equipment wizard.
    @ViewBuilder
    private var resumeSection: some View {
        if let draft = equipmentDraft, Self.offersEquipmentWizard(mode: workspaceMode) {
            Section(UiText.text("resume.title")) {
                NavigationLink {
                    equipmentWizard
                } label: {
                    VStack(alignment: .leading) {
                        Text(UiText.text(
                            "resume.equipment_wizard",
                            [
                                "number": String(draft.stepNumber),
                                "total": String(PhoneEquipmentWizardDraft.stepCount),
                            ]
                        ))
                        Text(UiText.text("resume.action"))
                            .font(.subheadline.bold())
                            .foregroundStyle(DemlemeColor.tint)
                    }
                }
                .accessibilityIdentifier("phone.more.resume")
                Button(UiText.text("resume.discard"), role: .destructive) {
                    PhoneEquipmentDraftStore().clear()
                    equipmentDraft = nil
                }
                .accessibilityIdentifier("phone.more.resume_discard")
            }
        }
    }

    private func link<Destination: View>(
        _ screen: PhoneMoreScreen,
        systemImage: String,
        @ViewBuilder destination: @escaping () -> Destination
    ) -> some View {
        NavigationLink {
            destination()
        } label: {
            Label(PhoneMoreText.title(screen), systemImage: systemImage)
        }
        .accessibilityIdentifier("phone.more.\(screen.rawValue)")
    }

    private func delivery(
        _ screen: PhoneDeliveryScreen,
        request: PhoneDeliveryRequest = PhoneDeliveryRequest()
    ) -> some View {
        PhoneDeliveryDestination(
            screen: screen,
            request: request,
            service: LivePhoneDeliveryService(api: live.api, workspace: live.workspace)
        ) { target in
            AnyView(SearchRecordDestination(target: target, live: live, isPad: false))
        }
    }
}

/// The screen keys of the iPhone "More" list and of the live compact screens (E15 opens from a batch).
enum PhoneMoreScreen: String, CaseIterable, Sendable {
    case e12
    case e13
    case e15
    case e16
    case e17
    case e19
    case e20
    case e22
    case e25
    case e26
    case e27
    case e29
    case e30
    case e32
    case e33
    case e36
    case e48
    case e49
    case e50
    case e61
    case e62
    case e63
}

/// One delivery screen (E27, E32, E33, E36) with its own store. Read-only screens show no action.
struct PhoneDeliveryDestination: View {
    let screen: PhoneDeliveryScreen
    let request: PhoneDeliveryRequest
    /// The screen of an E36 result.
    private let destination: ((SearchRecordTarget) -> AnyView)?
    @State private var store: PhoneDeliveryStore

    init(
        screen: PhoneDeliveryScreen,
        request: PhoneDeliveryRequest,
        service: any PhoneDeliveryService,
        destination: ((SearchRecordTarget) -> AnyView)? = nil
    ) {
        self.screen = screen
        self.request = request
        self.destination = destination
        _store = State(initialValue: PhoneDeliveryStore(service: service))
    }

    var body: some View {
        PhoneDeliveryView(
            route: PhoneDeliveryRoute(screen: screen),
            text: PhoneMoreText.deliveryText(screen),
            store: store,
            request: request,
            destination: destination
        )
    }
}

/// E30 with its own store. Pairing sends `device_create` only after a confirmation.
struct PhoneDevicePairingDestination: View {
    @State private var store: PhoneDeliveryStore

    init(service: any PhoneDeliveryService) {
        _store = State(initialValue: PhoneDeliveryStore(service: service))
    }

    var body: some View {
        PhoneDevicePairingView(
            route: PhoneDeliveryRoute(screen: .e30),
            text: PhoneMoreText.pairingText(),
            store: store
        )
    }
}
