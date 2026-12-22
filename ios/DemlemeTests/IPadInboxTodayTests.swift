@testable import Demleme
import Foundation
import Testing

/// E19 Today reads the unread notifications from the contract field `notifications`
/// (`OperatorToday`), and the iPad has an E61 route.
struct IPadE19TodayDecodeTests {
    private static let today = """
    {"date":"2026-12-22","brew_days":[],"active_batches":[],\
    "due_tasks":[{"batch_id":"b1","step_id":"s1","due_at":"2026-12-22T10:00:00Z","kind":"dry_hop"}],\
    "unread_notification_count":2,\
    "notifications":[\
    {"id":"n1","kind":"fermentation_temp_high","title":"no.such.catalog.key","created_at":"2026-12-22T09:00:00Z"},\
    {"id":"n2","kind":"reading_due","title":"","created_at":"2026-12-22T08:00:00Z"}]}
    """

    @Test("The notifications field fills the unread notifications section")
    func notifications() throws {
        let snapshot = try LiveIPadE19TodayService.decode(Data(Self.today.utf8))
        #expect(snapshot.sections.count == 4)
        let section = try #require(snapshot.sections.last)
        #expect(section.title == IPadE19TodayText.section("unread_notifications"))
        #expect(section.records.map(\.id) == ["n1", "n2"])
        // An unknown catalog key shows the kind as words; an empty key keeps the record fields.
        #expect(section.records.first?.title == "fermentation temp high")
        #expect(snapshot.sections[2].records.count == 1)
    }

    @Test("A response without notifications gives an empty section")
    func noNotifications() throws {
        let json = #"{"date":"2026-12-22","brew_days":[],"active_batches":[],"due_tasks":[],"#
            + #""unread_notification_count":0,"notifications":[]}"#
        let snapshot = try LiveIPadE19TodayService.decode(Data(json.utf8))
        #expect(snapshot.sections.allSatisfy { $0.records.isEmpty })
    }

    @Test("A body that is not an object is unreadable")
    func unreadable() {
        #expect(throws: IPadE19TodayServiceError.unreadableResponse) {
            try LiveIPadE19TodayService.decode(Data("[]".utf8))
        }
    }
}

@MainActor
struct IPadInboxRouteTests {
    @Test("The iPad sidebar has the E61 inbox next to Today, with no module")
    func route() {
        #expect(IPadRoute.inbox.screenKeys == "E61")
        #expect(IPadRoute.inbox.section == .production)
        #expect(IPadRoute.inbox.moduleID == nil)
        #expect(!IPadRoute.inbox.ownsNavigation)
        #expect(IPadRoute.inbox.title(locale: .en) == "Notifications")
        #expect(IPadRoute.inbox.title(locale: .tr) == "Bildirimler")
    }

    @Test("The inbox text uses the iPhone E61 texts; a failed load shows the error text")
    func text() {
        let ready = IPadNotificationInboxRoute.text(loadFailed: false, locale: .en)
        let failed = IPadNotificationInboxRoute.text(loadFailed: true, locale: .en)
        #expect(ready.title == PhoneMoreText.title(.e61, locale: .en))
        #expect(ready.emptyMessage == PhoneMoreText.text("empty_e61", locale: .en))
        #expect(failed.emptyMessage == PhoneMoreText.text("error", locale: .en))
    }
}
