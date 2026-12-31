import Testing

@testable import Demleme

/// Contract tests for the iPad sidebar routes (#803).
struct IPadRouteTests {
    @Test("Route values never equal a tab value")
    func valuesAreDistinctFromTabs() {
        let tabValues = Set(AppTab.allCases.map(\.rawValue))
        let routeValues = IPadRoute.allCases.map(\.tabValue)
        #expect(Set(routeValues).count == routeValues.count)
        #expect(tabValues.isDisjoint(with: routeValues))
    }

    @Test("A tab value resolves to the same route", arguments: IPadRoute.allCases)
    func tabValueRoundTrip(route: IPadRoute) {
        #expect(IPadRoute.route(forTabValue: route.tabValue) == route)
    }

    @Test("Every route has a screen key, a title and a symbol", arguments: IPadRoute.allCases)
    func routeHasStaticData(route: IPadRoute) {
        #expect(route.screenKeys.hasPrefix("E"))
        #expect(!route.title(locale: .en).isEmpty)
        #expect(!route.title(locale: .tr).isEmpty)
        #expect(!route.systemImage.isEmpty)
    }

    @Test("Each screen key is routed once")
    func screenKeysAreUnique() {
        let keys = IPadRoute.allCases.map(\.screenKeys)
        #expect(Set(keys).count == keys.count)
    }

    @Test("A shared iPad hides the screens of the member's own account")
    func sharedDeviceRoutes() {
        let hidden = IPadRoute.allCases.filter { !$0.isOnSharedDevice }
        #expect(Set(hidden) == [.account, .connectedApps])
    }

    @Test("A Home workspace hides the screens of the Business modules")
    func homeModeRoutes() {
        let hidden = IPadRoute.allCases.filter { !$0.isInHomeMode }
        let business: Set<IPadRoute> = [
            .suppliers, .purchaseOrders, .tradeCards, .finishedStock, .expectedDeliveries, .customers,
            .packagingOrders, .checklistTemplates, .checklistFill,
        ]
        #expect(Set(hidden) == business)
    }

    @Test("Every section has a route")
    func sectionsAreUsed() {
        for section in IPadRouteSection.allCases {
            #expect(IPadRoute.allCases.contains { $0.section == section })
        }
    }

    @Test("Module ids are known modules")
    func knownModules() {
        let known: Set<String> = ["core", "stock", "production", "team"]
        for route in IPadRoute.allCases {
            if let moduleID = route.moduleID { #expect(known.contains(moduleID)) }
        }
    }

    @Test("E50 lot traceability is in production with the stock module")
    func lotTraceRoute() {
        let route = IPadRoute.lotTrace
        #expect(route.screenKeys == "E50")
        #expect(route.section == .production)
        #expect(route.moduleID == "stock")
        #expect(!route.title(locale: .tr).isEmpty)
        #expect(!route.title(locale: .en).isEmpty)
    }

    @Test("The batch summary links to quality and release (E21)")
    func qualityLink() {
        #expect(RecipeBatchRoute.qualityLinkID == "batch_summary.quality")
        #expect(RecipeBatchRouteText.quality(locale: .tr) == "Kalite ve serbest bırakma")
        #expect(RecipeBatchRouteText.quality(locale: .en) == "Quality and release")
    }

    @Test("Screens with their own navigation are not wrapped")
    func ownNavigation() {
        let owners = IPadRoute.allCases.filter(\.ownsNavigation)
        #expect(owners == [.recipeKinds, .receiving, .vesselMove, .connectedApps, .support])
    }

    @Test("The internal E01-E10 index is not a sidebar route")
    func noDeliveryIndexRoute() {
        #expect(IPadRoute.allCases.allSatisfy { !$0.screenKeys.contains("–") })
        #expect(IPadRoute.route(forTabValue: "ipad.brewing") == nil)
    }

    @Test("E07 stock and E09 production board keep a sidebar route")
    func dailyRoutes() {
        #expect(IPadRoute.stock.moduleID == "stock")
        #expect(IPadRoute.productionBoard.moduleID == "production")
        #expect(IPadRoute.stock.section == .production)
        #expect(IPadRoute.productionBoard.section == .production)
    }

    @Test("Connected apps (E08) is a workspace route with no module")
    func connectedAppsRoute() {
        let route = IPadRoute.connectedApps
        #expect(route.screenKeys == "E08")
        #expect(route.section == .workspace)
        #expect(route.moduleID == nil)
        #expect(route.systemImage == "link")
        #expect(route.ownsNavigation)
        #expect(!route.title(locale: .en).isEmpty)
        #expect(!route.title(locale: .tr).isEmpty)
    }

    @Test("E40 shared device is a workspace route of the team module")
    func sharedDeviceRoute() {
        let route = IPadRoute.sharedDevice
        #expect(route.screenKeys == "E40")
        #expect(route.section == .workspace)
        #expect(route.moduleID == "team")
        #expect(route.title(locale: .en) == "Shared device")
        #expect(route.title(locale: .tr) == "Ortak cihaz")
    }

    @Test("E44 label information route is in the production section")
    func labelInfoRoute() {
        let route = IPadRoute.labelInfo
        #expect(route.section == .production)
        #expect(route.screenKeys == "E44")
        #expect(!route.title(locale: .tr).isEmpty)
        #expect(!route.title(locale: .en).isEmpty)
        #expect(route.moduleID == "production")
    }

    @Test("E14 import route is in the recipes section with a title")
    func importMatchRoute() {
        let route = IPadRoute.importMatch
        #expect(route.screenKeys == "E14")
        #expect(route.section == .recipes)
        #expect(route.moduleID == "core")
        #expect(!route.title(locale: .tr).isEmpty)
        #expect(!route.title(locale: .en).isEmpty)
    }

    @Test("E55 operator view is a production screen of the production module")
    func operatorViewRoute() {
        let route = IPadRoute.`operator`
        #expect(route.screenKeys == "E55")
        #expect(route.section == .production)
        #expect(route.moduleID == "production")
        #expect(!route.title(locale: .en).isEmpty)
        #expect(!route.title(locale: .tr).isEmpty)
    }

    @Test("E57 notification routing is a workspace route")
    func notificationRoutingRoute() {
        let route = IPadRoute.notificationRouting
        #expect(route.screenKeys == "E57")
        #expect(route.section == .workspace)
        #expect(route.moduleID == "core")
        #expect(route.title(locale: .en) == "Notification routing")
        #expect(route.title(locale: .tr) == "Bildirim yönlendirme")
    }

    @Test("E59 containers is a workspace route of the production module")
    func packageDefinitionsRoute() {
        let route = IPadRoute.packageDefinitions
        #expect(route.screenKeys == "E59")
        #expect(route.section == .workspace)
        #expect(route.moduleID == "production")
        #expect(route.title(locale: .en) == "Containers")
        #expect(route.title(locale: .tr) == "Kaplar")
    }

    @Test("E52 own ingredient is a recipe route")
    func customIngredientRoute() {
        let route = IPadRoute.customIngredient
        #expect(route.screenKeys == "E52")
        #expect(route.section == .recipes)
        #expect(route.moduleID == "core")
        #expect(route.title(locale: .en) == "Add own ingredient")
        #expect(route.title(locale: .tr) == "Kendi malzemeni ekle")
    }

    @Test("E42 audit log is a workspace route of the team module")
    func auditLogRoute() {
        let route = IPadRoute.auditLog
        #expect(route.screenKeys == "E42")
        #expect(route.section == .workspace)
        #expect(route.moduleID == "team")
        #expect(!route.ownsNavigation)
        #expect(!route.title(locale: .en).isEmpty)
        #expect(!route.title(locale: .tr).isEmpty)
    }

    @Test("Settings > Data is a workspace route with no module")
    func dataRoute() {
        let route = IPadRoute.data
        #expect(route.section == .workspace)
        #expect(route.moduleID == nil)
        #expect(!route.ownsNavigation)
        #expect(route.title(locale: .en) == "Data")
        #expect(route.title(locale: .tr) == "Veri")
    }

    @Test("E17 ingredient library is a recipe route")
    func ingredientLibraryRoute() {
        let route = IPadRoute.ingredientLibrary
        #expect(route.screenKeys == "E17")
        #expect(route.section == .recipes)
        #expect(route.moduleID == "core")
        #expect(!route.ownsNavigation)
        #expect(route.title(locale: .en) == "Ingredient library")
        #expect(route.title(locale: .tr) == "Malzeme kütüphanesi")
    }
}

/// Contract tests for the E48 account deletion link of the iPad account route (#1855).
struct IPadAccountDeletionLinkTests {
    @Test("The account route links to the E48 screen")
    func linkTargetsE48Screen() {
        #expect(IPadAccountDeletionLink.screenKey == "E48")
        #expect(IPadAccountDeletionLink.identifier == "ipad.account.deletion")
        #expect(IPadAccountDeletionLink.catalogKey == "account.delete")
        #expect(!IPadAccountDeletionLink.systemImage.isEmpty)
    }

    @Test("The deletion link has a title in each language", arguments: KatalogLocale.allCases)
    func linkHasTitle(locale: KatalogLocale) {
        let title = IPadAccountDeletionLink.title(locale: locale)
        #expect(!title.isEmpty)
        #expect(title != IPadAccountDeletionLink.catalogKey)
    }

    @Test("The Turkish and English fallback titles are different")
    func fallbackTitlesDiffer() {
        #expect(IPadAccountDeletionLink.titleTR != IPadAccountDeletionLink.titleEN)
        #expect(!IPadAccountDeletionLink.titleTR.isEmpty)
        #expect(!IPadAccountDeletionLink.titleEN.isEmpty)
    }

    @Test("An unknown locale key returns the fallback, not the key")
    func missingCatalogTextFallsBack() {
        let tr = UiText.text("account.delete", locale: .tr, fallback: IPadAccountDeletionLink.titleTR)
        let en = UiText.text("account.delete", locale: .en, fallback: IPadAccountDeletionLink.titleEN)
        #expect(!tr.isEmpty)
        #expect(!en.isEmpty)
        #expect(tr != "account.delete")
        #expect(en != "account.delete")
    }
}

/// Contract tests for the routes of #1952.
struct IPadQueueRouteTests {
    private static func check(
        _ route: IPadRoute,
        key: String,
        section: IPadRouteSection,
        moduleID: String
    ) {
        #expect(route.screenKeys == key)
        #expect(route.section == section)
        #expect(route.moduleID == moduleID)
        #expect(!route.ownsNavigation)
        #expect(!route.title(locale: .tr).isEmpty)
        #expect(!route.title(locale: .en).isEmpty)
    }

    @Test("E22 CIP and packaging is a production route")
    func cipPackagingRoute() {
        Self.check(.cipPackaging, key: "E22", section: .production, moduleID: "production")
    }

    @Test("E53 water report is a recipe route with a blank entry form")
    func waterReportRoute() {
        Self.check(.waterReport, key: "E53", section: .recipes, moduleID: "core")
        #expect(WaterReportDraft.blank.ions.map(\.id) == ["ca", "mg", "na", "so4", "cl", "hco3", "ph"])
        #expect(WaterReportDraft.blank.ions.allSatisfy { $0.value.isEmpty })
    }

    @Test("The permission gate follows the codes and the mode of the server")
    func permissionGate() {
        let home = WorkspaceContext(id: "w", permissions: ["recipe.view"], mode: "home")
        #expect(IPadRouteGate.gate(for: home) == .allowed)
        #expect(IPadRouteGate.gate(for: home, permission: "recipe.view") == .allowed)
        #expect(IPadRouteGate.gate(for: home, permission: IPadE53Route.writePermission) == .denied)
        #expect(IPadRouteGate.gate(for: home, businessOnly: true) == .businessOnly)
    }

    @Test("E56 Today layout is a production route for Business mode")
    func todayLayoutRoute() {
        Self.check(.todayLayout, key: "E56", section: .production, moduleID: "core")
        let business = WorkspaceContext(id: "w", permissions: [], mode: "business")
        #expect(IPadRouteGate.gate(for: business, businessOnly: true) == .allowed)
    }

    @Test("E45 daily tank round is a production route")
    func tankRoundRoute() {
        Self.check(.tankRound, key: "E45", section: .production, moduleID: "production")
    }

    @Test("E54 calibration is a workspace route that needs the equipment permission")
    func calibrationRoute() {
        Self.check(.calibration, key: "E54", section: .workspace, moduleID: "core")
        #expect(IPadE54Route.permission == "settings.equipment")
    }
}
