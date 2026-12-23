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

    @Test("Screens with their own navigation are not wrapped")
    func ownNavigation() {
        let owners = IPadRoute.allCases.filter(\.ownsNavigation)
        #expect(owners == [.brewing, .recipeKinds, .receiving, .vesselMove])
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
