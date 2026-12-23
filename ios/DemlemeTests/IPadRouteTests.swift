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

    @Test("E55 operator view is a production screen of the production module")
    func operatorViewRoute() {
        let route = IPadRoute.`operator`
        #expect(route.screenKeys == "E55")
        #expect(route.section == .production)
        #expect(route.moduleID == "production")
        #expect(!route.title(locale: .en).isEmpty)
        #expect(!route.title(locale: .tr).isEmpty)
    }
}
