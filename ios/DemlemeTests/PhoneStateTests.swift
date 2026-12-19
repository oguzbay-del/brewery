import Testing

@testable import Demleme

@MainActor
struct PhoneStateTests {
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

    @Test("Empty state has no action")
    func emptyStateHasNoAction() {
        let content = PhoneStateContent(
            kind: .empty,
            title: "Nothing here yet",
            message: "New items will appear here."
        )

        #expect(content.kind == .empty)
        #expect(content.accessibilityIdentifier == "phone.state.empty")
        #expect(content.kind.systemImage == "tray")
        #expect(content.message == "New items will appear here.")
        #expect(content.actionTitle == nil)
    }

    @Test("Offline state offers a retry action")
    func offlineStateOffersRetry() {
        let content = PhoneStateContent(
            kind: .offline,
            title: "Connection unavailable",
            message: "Check the connection and try again.",
            actionTitle: "Retry"
        )

        #expect(content.kind == .offline)
        #expect(content.accessibilityIdentifier == "phone.state.offline")
        #expect(content.kind.systemImage == "wifi.slash")
        #expect(content.actionTitle == "Retry")
    }

    @Test("Error state can omit the action")
    func errorStateCanOmitAction() {
        let content = PhoneStateContent(
            kind: .error,
            title: "Could not load",
            message: "Try again later."
        )

        #expect(content.kind == .error)
        #expect(content.accessibilityIdentifier == "phone.state.error")
        #expect(content.kind.systemImage == "exclamationmark.triangle")
        #expect(content.message == "Try again later.")
        #expect(content.actionTitle == nil)
    }
}
