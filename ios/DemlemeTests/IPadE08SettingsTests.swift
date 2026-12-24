@testable import Demleme
import Foundation
import HTTPTypes
import Testing

private let settingsRecord = """
{"settings":{"unit_system":"us","gravity_unit":null},"updated_at":null,"version":2}
"""

struct IPadE08SettingsTests {
    private func service(_ transport: QueuedTransport) -> LiveIPadE08SettingsService {
        LiveIPadE08SettingsService(api: transport.api)
    }

    @Test func settingsReadTheValuesAndTheETag() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(body: settingsRecord, etag: #""2""#),
        ])
        let settings = try await service(transport).settings()

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "GET")
        #expect(sent.path == "/v1/workspaces/ws-1/me/settings")
        #expect(settings == IPadE08Settings(values: ["unit_system": "us"], etag: #""2""#))
    }

    @Test func updateSendsAnExplicitNullWithIfMatch() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: settingsRecord)])
        _ = try await service(transport).update(.unitSystem, value: nil, etag: #""1""#)

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "PATCH")
        #expect(sent.path == "/v1/workspaces/ws-1/me/settings")
        #expect(sent.ifMatch == #""1""#)
        #expect(sent.headers[.contentType]?.hasPrefix("application/merge-patch+json") == true)
        #expect(sent.body == #"{"unit_system":null}"#)
    }

    @Test @MainActor func deniedLoadShowsTheDeniedState() async {
        let transport = QueuedTransport([QueuedTransport.session(), QueuedTransport.problem(403)])
        let store = IPadE08SettingsStore(service: service(transport))
        await store.load()
        #expect(store.phase == .denied)
    }

    @Test @MainActor func versionConflictLoadsTheCurrentValues() async {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(body: settingsRecord),
            QueuedTransport.problem(412),
            .init(body: settingsRecord),
        ])
        let store = IPadE08SettingsStore(service: service(transport))
        await store.load()
        await store.save(IPadE08Change(unit: .unitSystem, value: "metric"))

        #expect(store.notice == .changedElsewhere)
        #expect(store.value(of: .unitSystem) == "us")
    }

    /// The transport has no third reply, so the write gets no answer.
    @Test @MainActor func lostAnswerKeepsTheChoice() async {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: settingsRecord)])
        let store = IPadE08SettingsStore(service: service(transport))
        await store.load()
        let change = IPadE08Change(unit: .unitSystem, value: "metric")
        await store.save(change)

        #expect(store.notice == .failed)
        #expect(store.unsaved == change)
        #expect(store.value(of: .unitSystem) == "metric")
    }
}
