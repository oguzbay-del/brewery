@testable import Demleme
import Testing

struct PhoneOutOfScopeTests {
    @Test func tankMovementStaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e39)

        #expect(definition.screen == .e39)
        #expect(definition.conceptPanel == "pane-mv")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e39) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e39))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e39))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e39))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e39))
    }

    @Test func sharedDeviceUserSwitchStaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e40)

        #expect(definition.screen == .e40)
        #expect(definition.conceptPanel == "pane-us")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e40) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e40))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e40))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e40))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e40))
    }

    @Test func userInvitationAndRolesStayOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e41)

        #expect(definition.screen == .e41)
        #expect(definition.conceptPanel == "pane-us")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e41) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e41))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e41))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e41))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e41))

        let invite = PhoneCompactAction(
            id: "invite",
            title: "Invite",
            systemImage: nil,
            capability: .editToday
        )
        let presentation = PhoneCompactPresentation(
            screen: .e41,
            title: "User invitation and roles",
            sections: [],
            actions: [invite]
        )
        #expect(presentation.permittedActions.isEmpty)
    }

    @Test func qualityDeviationStaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e43)

        #expect(definition.screen == .e43)
        #expect(definition.conceptPanel == "pane-dvx")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e43) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e43))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e43))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e43))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e43))
    }

    @Test func auditLogStaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e42)

        #expect(definition.screen == .e42)
        #expect(definition.conceptPanel == "pane-au")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e42) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e42))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e42))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e42))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e42))
    }

    @Test func ownIngredientStaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e52)

        #expect(definition.screen == .e52)
        #expect(definition.conceptPanel == "pane-ci")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e52) == .outOfScope)
        #expect(definition.apiDependency == .missing("own ingredient"))
        #expect(!PhoneScreenScope.hasAdapter(for: .e52))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e52))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e52))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e52))
    }

    @Test func waterReportStaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e53)

        #expect(definition.screen == .e53)
        #expect(definition.conceptPanel == "pane-wr")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e53) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e53))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e53))
        #expect(!PhoneScreenScope.allows(.addTastingNote, for: .e53))
    }

    @Test func todayLayoutEditStaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e56)

        #expect(definition.screen == .e56)
        #expect(definition.conceptPanel == "pane-dz")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e56) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e56))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e56))

        let edit = PhoneCompactAction(
            id: "edit",
            title: "Edit",
            systemImage: nil,
            capability: .editToday
        )
        let presentation = PhoneCompactPresentation(
            screen: .e56,
            title: "Today layout",
            sections: [],
            actions: [edit]
        )
        #expect(presentation.permittedActions.isEmpty)
    }

    @Test func e58StaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e58)

        #expect(definition.screen == .e58)
        #expect(definition.conceptPanel == "pane-md")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e58) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e58))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e58))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e58))
    }

    @Test func containersAndEquipmentSettingsStayOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e59)

        #expect(definition.screen == .e59)
        #expect(definition.conceptPanel == "pane-kp")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e59) == .outOfScope)
        #expect(!PhoneScreenScope.hasAdapter(for: .e59))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e59))

        let action = PhoneCompactAction(
            id: "run",
            title: "Run",
            systemImage: nil,
            capability: .runTool
        )
        let presentation = PhoneCompactPresentation(
            screen: .e59,
            title: "Containers",
            sections: [],
            actions: [action]
        )
        #expect(presentation.permittedActions.isEmpty)
    }
}
