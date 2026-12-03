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
}
