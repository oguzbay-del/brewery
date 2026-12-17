import Testing

@testable import Demleme

@MainActor
struct PhoneStateTests {
    @Test("E34 empty state uses the shared presentation")
    func emptyStateUsesSharedPresentation() {
        let content = PhoneStateContent(kind: .empty, title: "No records")

        #expect(content.kind.systemImage == "tray")
        #expect(content.accessibilityIdentifier == "phone.state.empty")
    }

    @Test("E34 offline state uses the shared presentation")
    func offlineStateUsesSharedPresentation() {
        let content = PhoneStateContent(kind: .offline, title: "Connection unavailable")

        #expect(content.kind.systemImage == "wifi.slash")
        #expect(content.accessibilityIdentifier == "phone.state.offline")
    }

    @Test("E34 error state uses the shared presentation")
    func errorStateUsesSharedPresentation() {
        let content = PhoneStateContent(kind: .error, title: "Could not load")

        #expect(content.kind.systemImage == "exclamationmark.triangle")
        #expect(content.accessibilityIdentifier == "phone.state.error")
    }

    @Test("Every E34 state has a stable accessibility identifier")
    func stateIdentifiersAreStable() {
        let identifiers = PhoneStateKind.allCases.map(\.accessibilityIdentifier)

        #expect(identifiers == [
            "phone.state.empty",
            "phone.state.offline",
            "phone.state.error",
            "phone.state.conflict",
        ])
        #expect(Set(identifiers).count == PhoneStateKind.allCases.count)
    }

    @Test("Every E34 state has a distinct system image")
    func stateImagesAreDistinct() {
        let images = PhoneStateKind.allCases.map(\.systemImage)

        #expect(images == [
            "tray",
            "wifi.slash",
            "exclamationmark.triangle",
            "arrow.triangle.2.circlepath",
        ])
        #expect(Set(images).count == PhoneStateKind.allCases.count)
    }

    @Test("Empty optional text is normalized")
    func emptyOptionalTextIsRemoved() {
        let content = PhoneStateContent(
            kind: .error,
            title: "Could not load",
            message: " ",
            actionTitle: "\n"
        )

        #expect(content.message == nil)
        #expect(content.actionTitle == nil)
    }

    @Test("Feature text remains unchanged")
    func featureTextIsPreserved() {
        let content = PhoneStateContent(
            kind: .conflict,
            title: "Record changed",
            message: "Reload before you continue.",
            actionTitle: "Reload"
        )

        #expect(content.title == "Record changed")
        #expect(content.message == "Reload before you continue.")
        #expect(content.actionTitle == "Reload")
        #expect(content.accessibilityIdentifier == "phone.state.conflict")
    }
}
