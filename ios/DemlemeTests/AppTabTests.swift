import Testing

@testable import Demleme

/// Contract tests for the `AppTab` navigation enum.
struct AppTabTests {
    /// The tab order that the app and the web route table expect.
    private static let expectedOrder: [AppTab] = [.home, .recipes, .batches, .containers, .settings]

    @Test("All tabs exist in the declared order")
    func allCases() {
        #expect(AppTab.allCases == Self.expectedOrder)
        #expect(AppTab.allCases.count == 5)
    }

    @Test("id equals the raw value", arguments: AppTab.allCases)
    func idEqualsRawValue(tab: AppTab) {
        #expect(tab.id == tab.rawValue)
    }

    @Test("Every tab has a unique id")
    func uniqueIdentifiers() {
        let identifiers = AppTab.allCases.map(\.id)
        #expect(Set(identifiers).count == identifiers.count)
    }

    @Test("Every tab has a unique raw value")
    func uniqueRawValues() {
        let rawValues = AppTab.allCases.map(\.rawValue)
        #expect(Set(rawValues).count == rawValues.count)
    }

    @Test("Module mapping follows the navigation contract")
    func moduleMapping() {
        #expect(AppTab.home.moduleID == nil)
        #expect(AppTab.settings.moduleID == nil)
        #expect(AppTab.recipes.moduleID == "core")
        #expect(AppTab.batches.moduleID == "core")
        #expect(AppTab.containers.moduleID == "production")
    }

    @Test("Only home and settings have no module")
    func tabsWithoutModule() {
        let tabsWithoutModule = AppTab.allCases.filter { $0.moduleID == nil }
        #expect(tabsWithoutModule == [.home, .settings])
        #expect(AppTab.allCases.filter { $0.moduleID != nil }.count == 3)
    }

    @Test("Every required module is a known module")
    func knownModules() {
        let knownModules: Set<String> = ["core", "production"]
        for tab in AppTab.allCases {
            guard let moduleID = tab.moduleID else { continue }
            #expect(knownModules.contains(moduleID), "Unknown module \(moduleID) for \(tab.rawValue)")
        }
    }

    @Test("titleKey is the nav key for the raw value", arguments: AppTab.allCases)
    func titleKeyFormat(tab: AppTab) {
        #expect(tab.titleKey == "nav.\(tab.rawValue)")
        #expect(tab.titleKey.hasPrefix("nav."))
    }

    @Test("Every title key is unique")
    func uniqueTitleKeys() {
        let keys = AppTab.allCases.map(\.titleKey)
        #expect(Set(keys).count == keys.count)
    }

    @Test("Every title key resolves to a localized label")
    func localizedTitles() {
        for locale in [KatalogLocale.tr, KatalogLocale.en] {
            for tab in AppTab.allCases {
                let value = UiText.text(tab.titleKey, locale: locale)
                #expect(!value.isEmpty, "Empty title for \(tab.titleKey) in \(locale)")
                #expect(value != tab.titleKey, "Missing translation for \(tab.titleKey) in \(locale)")
            }
        }
    }

    @Test("Every tab has a system image name", arguments: AppTab.allCases)
    func systemImageIsNotEmpty(tab: AppTab) {
        #expect(!tab.systemImage.isEmpty)
    }

    @Test("Only an off module hides its tab", arguments: AppTab.allCases)
    func tabVisibilityMatchesModuleAccess(tab: AppTab) {
        #expect(tab.isVisible(for: .on))
        #expect(tab.isVisible(for: .readOnly))
        #expect(tab.isVisible(for: .loading))
        #expect(tab.isVisible(for: .unknown))
        #expect(!tab.isVisible(for: .off))
    }

    // MARK: - E60 iPhone tab bar (issue #1327)

    /// E60 keeps the iPhone tab bar. This test pins the tab bar to the five app tabs.
    /// It does not test a detail screen, a sheet or a deep link: PR #806 owns those.
    @Test("The iPhone tab bar keeps all five tabs")
    func tabBarKeepsAllTabs() {
        let tabBarTabs = AppTab.allCases
        #expect(tabBarTabs.count == 5)
        #expect(tabBarTabs == Self.expectedOrder)
        #expect(Set(tabBarTabs.map(\.systemImage)).count == tabBarTabs.count)
    }

    /// Home is the first tab and the fallback when the stored selection is not valid.
    @Test("Home is the first tab and the fallback selection")
    func homeIsDefaultSelection() {
        #expect(AppTab.allCases.first == .home)
        #expect(AppTab(rawValue: "unknown") == nil)
        #expect((AppTab(rawValue: "unknown") ?? .home) == .home)
    }

    /// The scene storage keeps the tab raw value. A stored value must select the same tab.
    @Test("A stored tab raw value resolves to the same tab", arguments: AppTab.allCases)
    func storedTabRoundTrip(tab: AppTab) {
        #expect(AppTab(rawValue: tab.rawValue) == tab)
    }

    /// The recipe and batch list (E11) and Settings own a split view; the shell must not wrap them.
    @Test("Only split-view tabs own their navigation")
    func ownsNavigation() {
        #expect(AppTab.allCases.filter(\.ownsNavigation) == [.recipes, .batches, .settings])
    }

    /// Text for the E11 route comes from the catalog or the local table, never a raw key.
    @MainActor
    @Test("The E11 route labels are not raw keys")
    func recipeBatchRouteLabels() {
        let labels = RecipeBatchRouteText.labels
        for text in [labels.search, labels.favorites, labels.folder, labels.tag, labels.stage] {
            #expect(!text.isEmpty)
            #expect(!text.contains("."))
        }
        #expect(RecipeBatchRouteText.stages.map(\.id).first == "planned")
        #expect(RecipeBatchRouteText.stages.allSatisfy { !$0.label.hasPrefix("batches.") })
    }
}

/// The iPhone field (Saha) view keeps the field tabs only (#391).
struct AppTabFieldViewTests {
    @Test("The field view hides recipes and keeps scan, batches, kegs and settings")
    func fieldViewTabs() {
        let field = AppTab.allCases.filter(\.isInFieldView)
        #expect(field == [.home, .batches, .containers, .settings])
    }
}
