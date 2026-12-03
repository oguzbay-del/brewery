@testable import Demleme
import Testing

struct ProductScreenReferenceTests {
    @Test func coversExactKeysAndPanels() {
        #expect(ProductScreenReference.all.map(\.key.rawValue) == ProductScreenKey.allCases.map(\.rawValue))
        #expect(ProductScreenReference.all.map(\.conceptPanel) == [
            "pane-au", "pane-dvx", "pane-lb", "pane-tt", "pane-pb",
            "pane-sc", "pane-ac", "pane-tk", "pane-lt", "pane-hw",
        ])
    }

    @Test func onlyScreensWithAuthorizedAPIsAreReady() {
        let ready = ProductScreenReference.all
            .filter { $0.availability == .ready }
            .map(\.key)
        #expect(ready == [.e46, .e47, .e51])
    }

    @Test func protectedOwnersRemainBlocked() {
        #expect(
            ProductScreenReference.reference(for: .e48).availability
                == .blocked(.activeSecurityOwner)
        )
        #expect(
            ProductScreenReference.reference(for: .e49).availability
                == .blocked(.activePullRequest(776))
        )
    }

    @Test func compactAdaptersHaveExactScope() {
        let compact = ProductScreenReference.all
            .filter(\.supportsCompactAdapter)
            .map(\.key)
        #expect(compact == [.e46, .e48, .e49, .e50, .e51])
    }

    @Test func routesPreserveBlockedOwnersAndEligibleFlows() {
        #expect(ProductScreenReference.reference(for: .e46).route == .batchStart)
        #expect(ProductScreenReference.reference(for: .e47).route == .recipeScale)
        #expect(ProductScreenReference.reference(for: .e51).route == .calculationResult)
        #expect(
            ProductScreenReference.reference(for: .e48).route
                == .blocked(.activeSecurityOwner)
        )
        #expect(
            ProductScreenReference.reference(for: .e49).route
                == .blocked(.activePullRequest(776))
        )
    }

    @Test func copyHasTurkishAndEnglishScreenNames() {
        #expect(ProductScreenCopy.title(.e42, locale: .tr) == "Denetim kaydı")
        #expect(ProductScreenCopy.title(.e42, locale: .en) == "Audit log")
        #expect(ProductScreenCopy.text("batch.create", locale: .tr) == "Parti oluştur")
        #expect(ProductScreenCopy.text("batch.create", locale: .en) == "Create batch")
    }
}
