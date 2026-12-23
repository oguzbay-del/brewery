@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import SwiftUI
import Testing

struct PhoneAppearanceTests {
    @Test func storedDarkModeUsesDarkColorScheme() {
        let appearance = PhoneAppearance(storedValue: "dark")
        #expect(appearance == .dark)
        #expect(appearance.preferredColorScheme == .dark)
    }

    @Test func systemModeKeepsTheSystemColorScheme() {
        let appearance = PhoneAppearance(storedValue: "system")
        #expect(appearance == .system)
        #expect(appearance.preferredColorScheme == nil)
    }

    @Test func unknownStoredValueFallsBackToSystem() {
        let appearance = PhoneAppearance(storedValue: "invalid")
        #expect(appearance == .system)
        #expect(appearance.preferredColorScheme == nil)
    }
}

struct PhoneNotificationPreferencesTests {
    @Test func saveBodyCarriesTheQuietHours() throws {
        let preferences = PhoneNotificationPreferences(
            timeZone: "Europe/Istanbul",
            pushEnabled: true,
            emailEnabled: false,
            dailySummary: true,
            summaryTime: "08:30",
            quietStart: "22:00",
            quietEnd: "07:00"
        )

        let data = try PhoneNotificationPreferencesBody(preferences: preferences).jsonBody()
        let body = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])

        #expect(body["timezone"] as? String == "Europe/Istanbul")
        #expect(body["push_enabled"] as? Bool == true)
        #expect(body["email_enabled"] as? Bool == false)
        #expect(body["daily_summary"] as? Bool == true)
        #expect(body["summary_time"] as? String == "08:30")
        #expect(body["quiet_start"] as? String == "22:00")
        #expect(body["quiet_end"] as? String == "07:00")
        #expect((body["clear_quiet_hours"] as? Bool) == nil)
        // The body holds the seven preference keys only: no other field is sent.
        #expect(body.keys.count == 7)
    }

    @Test func removingTheQuietHoursSendsTheClearFlag() throws {
        var preferences = PhoneNotificationPreferences.placeholder()
        preferences.quietStart = nil
        preferences.quietEnd = nil
        #expect(preferences.clearsQuietHours)

        let data = try PhoneNotificationPreferencesBody(
            preferences: preferences,
            clearQuietHours: preferences.clearsQuietHours
        ).jsonBody()
        let body = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])

        #expect(body["clear_quiet_hours"] as? Bool == true)
        #expect((body["quiet_start"] as? String) == nil)
        #expect((body["quiet_end"] as? String) == nil)
    }

    @Test func halfQuietHoursAreDetected() {
        var preferences = PhoneNotificationPreferences.placeholder()
        preferences.quietStart = "22:00"
        preferences.quietEnd = nil
        #expect(preferences.hasHalfQuietHours)
        #expect(!preferences.clearsQuietHours)
    }

    @Test func e57IsAShortActionScreen() {
        let definition = PhoneScreenScope.definition(for: .e57)

        #expect(definition.screen == .e57)
        #expect(definition.conceptPanel == "pane-nt")
        #expect(definition.mode == .shortActions)
        #expect(
            definition.apiDependency
                == .documented(["notificationpreference_get", "notificationpreference_put"])
        )
        #expect(PhoneScreenScope.hasAdapter(for: .e57))
    }
}

/// One summary that a test uses.
private func sampleSummary() -> PhoneSubscriptionSummary {
    PhoneSubscriptionSummary(
        access: "full",
        accessSource: "subscription",
        planKey: "home",
        trialEndsAt: Date(timeIntervalSince1970: 1_800_000_000),
        validUntil: nil,
        subscriptions: []
    )
}

@Suite("Phone settings subscription")
struct PhoneSubscriptionTests {
    @Test func sectionHasOnlyTheReloadControl() {
        #expect(PhoneSubscriptionSection.controlIdentifiers == ["phone.settings.subscription.reload"])
    }

    @Test func sectionHasNoPurchaseControl() {
        for identifier in PhoneSubscriptionSection.identifiers {
            #expect(!identifier.contains("purchase"))
            #expect(!identifier.contains("buy"))
            #expect(!identifier.contains("subscribe"))
            #expect(!identifier.contains("checkout"))
        }
    }

    @Test func unconfiguredLoaderReportsNotConfigured() async {
        await #expect(throws: PhoneSubscriptionError.notConfigured) {
            try await PhoneSubscriptionLoader.unconfigured()
        }
    }

    @Test func accessTextComesFromTheCatalog() {
        #expect(PhoneSubscriptionText.access("full") == UiText.text("subscription.access_full"))
        #expect(
            PhoneSubscriptionText.access("read_only")
                == UiText.text("subscription.access_read_only")
        )
    }

    @Test func unknownServerValueIsShownAsTheServerSentIt() {
        #expect(PhoneSubscriptionText.access("trial_access") == "trial_access")
        #expect(PhoneSubscriptionText.status("paused") == "paused")
        #expect(PhoneSubscriptionText.accessSource("gift") == "gift")
    }

    @Test func planWithoutValueUsesTheCatalogText() {
        #expect(PhoneSubscriptionText.plan(nil) == UiText.text("subscription.plan_none"))
        #expect(PhoneSubscriptionText.plan("home") == UiText.text("subscription.plan_home"))
        #expect(
            PhoneSubscriptionText.plan("business") == UiText.text("subscription.plan_business")
        )
    }

    @Test func loadedStateKeepsTheServerValues() {
        let summary = PhoneSubscriptionSummary(
            access: "read_only",
            accessSource: "none",
            planKey: nil,
            trialEndsAt: Date(timeIntervalSince1970: 1_800_000_000),
            validUntil: nil,
            subscriptions: []
        )
        #expect(PhoneSubscriptionState.loaded(summary) == .loaded(summary))
        #expect(PhoneSubscriptionState.loaded(summary) != .failed)
    }

    @Test func mappingCopiesTheServerValues() throws {
        let json = """
        {
          "access": "full",
          "access_source": "subscription",
          "plan_key": "home",
          "seats": 1,
          "trial_ends_at": "2027-01-15T12:00:00Z",
          "valid_until": null,
          "subscriptions": [
            {
              "source": "web",
              "product_key": "plan.home.monthly",
              "status": "active",
              "period_ends_at": "2027-02-15T12:00:00Z"
            }
          ]
        }
        """
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let state = try decoder.decode(
            Components.Schemas.SubscriptionState.self,
            from: Data(json.utf8)
        )
        let trialEnd = try #require(
            ISO8601DateFormatter().date(from: "2027-01-15T12:00:00Z")
        )
        let periodEnd = try #require(
            ISO8601DateFormatter().date(from: "2027-02-15T12:00:00Z")
        )
        let summary = PhoneSubscriptionSummary(state)
        #expect(summary.access == "full")
        #expect(summary.accessSource == "subscription")
        #expect(summary.planKey == "home")
        #expect(summary.trialEndsAt == trialEnd)
        #expect(summary.validUntil == nil)
        #expect(
            summary.subscriptions == [
                PhoneSubscriptionEntry(
                    source: "web",
                    productKey: "plan.home.monthly",
                    status: "active",
                    periodEndsAt: periodEnd
                )
            ]
        )
    }

    @Test func serverReturnsTheSummaryForOk() async throws {
        let summary = sampleSummary()
        let load = PhoneSubscriptionLoader.server { .summary(summary) }
        let value = try await load()
        #expect(value == summary)
    }

    @Test func serverThrowsForADeclaredError() async {
        let load = PhoneSubscriptionLoader.server { .declaredError(.notFound) }
        await #expect(throws: PhoneSubscriptionError.notFound) {
            try await load()
        }
    }

    @Test func serverThrowsForAnUndocumentedStatus() async {
        let load = PhoneSubscriptionLoader.server { .undocumented(418) }
        await #expect(throws: PhoneSubscriptionError.unexpectedStatus(418)) {
            try await load()
        }
    }

    @Test func serverPassesThroughAThrownError() async {
        let load = PhoneSubscriptionLoader.server {
            throw PhoneSubscriptionError.unexpectedStatus(502)
        }
        await #expect(throws: PhoneSubscriptionError.unexpectedStatus(502)) {
            try await load()
        }
    }

    @Test func loadingMovesToLoadedWhenTheLoaderReturns() async {
        let summary = sampleSummary()
        #expect(PhoneSubscriptionState.loading != .loaded(summary))
        let state = await PhoneSubscriptionState.resolve { summary }
        #expect(state == .loaded(summary))
    }

    @Test func loadingMovesToFailedWhenTheLoaderThrows() async {
        #expect(PhoneSubscriptionState.loading != .failed)
        let state = await PhoneSubscriptionState.resolve {
            throw PhoneSubscriptionError.notConfigured
        }
        #expect(state == .failed)
    }
}

@Suite("Phone settings subscription scope")
struct PhoneSubscriptionScopeTests {
    @Test func e35IsAReadOnlySubscriptionScreen() {
        let screen = PhoneDeliveryScreen.e35

        #expect(screen.panelID == "pane-sub")
        #expect(screen.mode == .full)
        #expect(screen.readOperations == ["subscription_get"])
        #expect(screen.writeOperations.isEmpty)
        #expect(PhoneDeliveryActionPolicy.permits(operation: "billing_checkout", for: screen) == false)
    }
}

/// Live calls of E57 (`pane-nt`) against a stub transport.
@Suite("Phone settings notification preferences live")
struct NotificationPreferencesLiveTests {
    private static let serverURL = URL(string: "https://api.test")!
    private static let preferencesPath = "/v1/workspaces/w1/me/notification-preferences"
    private static let preferencesJSON = """
    {
      "timezone": "Europe/Istanbul",
      "push_enabled": true,
      "email_enabled": false,
      "daily_summary": true,
      "summary_time": "08:30",
      "quiet_start": "22:00",
      "quiet_end": "07:00"
    }
    """

    private static func preferences() -> PhoneNotificationPreferences {
        PhoneNotificationPreferences(
            timeZone: "Europe/Istanbul",
            pushEnabled: true,
            emailEnabled: false,
            dailySummary: true,
            summaryTime: "08:30",
            quietStart: "22:00",
            quietEnd: "07:00"
        )
    }

    private static func makeClient(recorder: RequestRecorder) -> Client {
        let transport = StubTransport(recorder: recorder) { _ in
            StubReply(status: .ok, json: preferencesJSON)
        }
        return APIClient(serverURL: serverURL, transport: transport).client
    }

    @Test func loadDecodesThePreferences() async throws {
        let recorder = RequestRecorder()
        let client = Self.makeClient(recorder: recorder)

        let preferences = try await NotificationPreferencesAPI.load(
            workspaceID: "w1",
            client: client
        )

        #expect(preferences.timeZone == "Europe/Istanbul")
        #expect(preferences.pushEnabled == true)
        #expect(preferences.emailEnabled == false)
        #expect(preferences.dailySummary == true)
        #expect(preferences.summaryTime == "08:30")
        #expect(preferences.quietStart == "22:00")
        #expect(preferences.quietEnd == "07:00")

        let requests = await recorder.requests
        #expect(requests.count == 1)
        #expect(requests.first?.method == "GET")
        #expect(requests.first?.path == Self.preferencesPath)
    }

    @Test func saveSendsThePreferencesBody() async throws {
        let recorder = RequestRecorder()
        let client = Self.makeClient(recorder: recorder)

        try await NotificationPreferencesAPI.save(
            workspaceID: "w1",
            body: PhoneNotificationPreferencesBody(preferences: Self.preferences()),
            client: client
        )

        let requests = await recorder.requests
        #expect(requests.count == 1)
        #expect(requests.first?.method == "PUT")
        #expect(requests.first?.path == Self.preferencesPath)
        let body = try #require(
            JSONSerialization.jsonObject(
                with: Data((requests.first?.body ?? "").utf8)
            ) as? [String: Any]
        )
        #expect(body["timezone"] as? String == "Europe/Istanbul")
        #expect(body["push_enabled"] as? Bool == true)
        #expect(body["email_enabled"] as? Bool == false)
        #expect(body["daily_summary"] as? Bool == true)
        #expect(body["summary_time"] as? String == "08:30")
        #expect(body["quiet_start"] as? String == "22:00")
        #expect(body["quiet_end"] as? String == "07:00")
        #expect((body["clear_quiet_hours"] as? Bool) == nil)
    }

    @Test func removedQuietHoursSendTheClearFlag() async throws {
        let recorder = RequestRecorder()
        let client = Self.makeClient(recorder: recorder)
        var preferences = Self.preferences()
        preferences.quietStart = nil
        preferences.quietEnd = nil

        try await NotificationPreferencesAPI.save(
            workspaceID: "w1",
            body: PhoneNotificationPreferencesBody(
                preferences: preferences,
                clearQuietHours: preferences.clearsQuietHours
            ),
            client: client
        )

        let requests = await recorder.requests
        #expect(requests.count == 1)
        let body = try #require(
            JSONSerialization.jsonObject(
                with: Data((requests.first?.body ?? "").utf8)
            ) as? [String: Any]
        )
        #expect(body["clear_quiet_hours"] as? Bool == true)
        #expect((body["quiet_start"] as? String) == nil)
        #expect((body["quiet_end"] as? String) == nil)
    }
}

/// Records the requests that the stub transport receives.
private actor RequestRecorder {
    struct RecordedRequest: Sendable {
        let method: String
        let path: String
        let body: String
    }

    private var items: [RecordedRequest] = []

    var requests: [RecordedRequest] {
        items
    }

    func append(_ request: RecordedRequest) {
        items.append(request)
    }
}

/// The answer of the stub transport.
private struct StubReply: Sendable {
    let status: HTTPResponseStatus
    let json: String
}

/// A transport that records the request and returns a fixed answer.
private struct StubTransport: ClientTransport {
    let recorder: RequestRecorder
    let reply: @Sendable (HTTPRequest) -> StubReply

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL: URL,
        operationID: String
    ) async throws -> HTTPResponse {
        var payload = ""
        if let body {
            let bytes = try await body.collect(upTo: 1_000_000)
            payload = String(decoding: bytes, as: UTF8.self)
        }
        await recorder.append(
            RequestRecorder.RecordedRequest(
                method: request.method.rawValue,
                path: request.path,
                body: payload
            )
        )
        let answer = reply(request)
        return HTTPResponse(
            status: answer.status,
            headerFields: [HTTPField(name: .contentType, value: "application/json")],
            body: HTTPBody(string: answer.json)
        )
    }
}
