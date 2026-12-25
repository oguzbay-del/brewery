@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

@MainActor
struct IPadE40SharedUserStoreTests {
    private func type(_ pin: String, in store: IPadE40SharedUserStore) {
        for digit in pin.compactMap(\.wholeNumberValue) { store.enter(digit) }
    }

    @Test func loadShowsTheMembers() async {
        let store = IPadE40SharedUserStore(mode: SharedDeviceBench().mode)
        await store.load()
        #expect(store.phase == .ready(sharedDeviceMembers))
        #expect(sharedDeviceMembers.map(\.initials) == ["MD", "E"])
    }

    @Test func loadShowsEmptyAndFailed() async {
        let empty = IPadE40SharedUserStore(mode: SharedDeviceBench(service: FakeSharedDeviceService(members: [])).mode)
        await empty.load()
        #expect(empty.phase == .empty)

        let offline = FakeSharedDeviceService(problem: URLError(.notConnectedToInternet))
        let failed = IPadE40SharedUserStore(mode: SharedDeviceBench(service: offline).mode)
        await failed.load()
        #expect(failed.phase == .failed)
    }

    @Test func aModuleThatIsOffOffersToTurnOffTheModeHere() async {
        let bench = SharedDeviceBench()
        let store = IPadE40SharedUserStore(mode: bench.mode)
        await store.load()
        // Only the module state opens this way out.
        store.turnOffHere()
        #expect(bench.mode.isOn)

        await bench.service.fail(with: SharedDeviceProblem.moduleOff)
        await store.load()
        #expect(store.phase == .moduleOff)
        #expect(bench.mode.isOn)

        // The module is on again: the members come back.
        await bench.service.fail(with: nil)
        await store.load()
        #expect(store.phase == .ready(sharedDeviceMembers))

        // With an expired subscription the members load, and the switch is refused.
        await bench.service.fail(with: SharedDeviceProblem.moduleOff)
        store.select(sharedDeviceMembers[0])
        type("123456", in: store)
        #expect(await !store.unlock())
        #expect(store.phase == .moduleOff)
        #expect(store.selected == nil)

        store.turnOffHere()
        #expect(!bench.mode.isOn)
        #expect(bench.identities.identity() == nil)
        #expect(bench.tokens.token() == nil)
        #expect(bench.monitor.isSignedOut)
    }

    @Test func pinNeedsAMemberAndSixDigits() async {
        let bench = SharedDeviceBench()
        let store = IPadE40SharedUserStore(mode: bench.mode)
        store.enter(1)
        #expect(store.pin.isEmpty)

        store.select(sharedDeviceMembers[0])
        type("12345", in: store)
        #expect(await !store.unlock())
        store.deleteDigit()
        type("5678", in: store)
        #expect(store.pin == "123456")
        // Another member starts with an empty pad.
        store.select(sharedDeviceMembers[1])
        #expect(store.pin.isEmpty)
    }

    @Test func theRightPinSignsIn() async {
        let bench = SharedDeviceBench()
        let store = IPadE40SharedUserStore(mode: bench.mode)
        store.select(sharedDeviceMembers[1])
        type("123456", in: store)
        #expect(await store.unlock())
        #expect(store.pin.isEmpty)
        #expect(bench.tokens.token() == "member-m2")
    }

    @Test func refusalsClearThePinAndNameTheReason() async {
        let bench = SharedDeviceBench()
        let store = IPadE40SharedUserStore(mode: bench.mode)
        store.select(sharedDeviceMembers[0])
        type("000000", in: store)
        #expect(await !store.unlock())
        #expect(store.entry == .wrongPin)
        #expect(store.pin.isEmpty)
        #expect(store.selected == sharedDeviceMembers[0])

        let reasons: [(any Error, IPadE40SharedUserStore.Entry)] = [
            (SharedDeviceProblem.pinLocked, .pinLocked),
            (SharedDeviceProblem.tooManyAttempts, .tooManyAttempts),
            (URLError(.timedOut), .failed)
        ]
        for (problem, entry) in reasons {
            await bench.service.fail(with: problem)
            type("123456", in: store)
            #expect(await !store.unlock())
            #expect(store.entry == entry)
        }
        #expect(bench.tokens.token() == nil)
    }
}

/// Gives one answer and keeps the device key header of each request.
private actor DeviceTransport: ClientTransport {
    private let status: HTTPResponse.Status
    private let json: String?
    private(set) var requests: [String] = []

    init(_ status: HTTPResponse.Status, _ json: String?) {
        self.status = status
        self.json = json
    }

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let key = request.headerFields[HTTPField.Name("X-Device-Key")!] ?? "none"
        requests.append("\(operationID) \(key)")
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = status.code < 400 ? "application/json" : "application/problem+json"
        return (response, json.map { HTTPBody($0) })
    }
}

private struct Refusal {
    let status: HTTPResponse.Status
    let code: String
    let issue: String?
    let expected: SharedDeviceProblem
}

struct LiveSharedDeviceServiceTests {
    private func service(_ transport: DeviceTransport) throws -> LiveSharedDeviceService {
        try LiveSharedDeviceService(api: APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport,
            middleware: APIHeadersMiddleware(tokenProvider: { nil }, clearToken: { _ in })
        ))
    }

    private func problem(_ status: Int, _ code: String, issue: String?) -> String {
        let errors = issue.map { #"[{"field":"/","code":"\#($0)"}]"# } ?? "[]"
        return """
        {"type":"/errors/\(code)","title":"Problem","status":\(status),"code":"\(code)","request_id":"r",\
        "errors":\(errors)}
        """
    }

    @Test func readsTheMembersWithTheDeviceKey() async throws {
        let transport = DeviceTransport(.ok, #"[{"member_id":"m1","display_name":"Mert Demir"}]"#)
        let members = try await service(transport).members(of: sharedDeviceIdentity)
        #expect(members == [sharedDeviceMembers[0]])
        #expect(await transport.requests == ["shareddevices_members \(sharedDeviceIdentity.key)"])
    }

    @Test func readsTheSessionOfASwitch() async throws {
        let transport = DeviceTransport(.ok, """
        {"session":{"id":"0192f1c0-7a3b-7000-8000-00000000004a","client":"shared_device","token":"opaque",\
        "csrf_token":null,"expires_at":"2026-11-14T22:00:00Z"},\
        "device_session_id":"0192f1c0-7a3b-7000-8000-00000000004b",\
        "member":{"member_id":"m1","display_name":"Mert Demir"},"idle_timeout_min":7}
        """)
        let session = try await service(transport).switchUser(on: sharedDeviceIdentity, memberID: "m1", pin: "123456")
        #expect(session.token == "opaque")
        #expect(session.member == sharedDeviceMembers[0])
        #expect(session.idleTimeoutMin == 7)
    }

    @Test func lockNeedsNoBody() async throws {
        let transport = DeviceTransport(.noContent, nil)
        try await service(transport).lock(sharedDeviceIdentity)
        #expect(await transport.requests == ["shareddevices_lock \(sharedDeviceIdentity.key)"])
    }

    @Test func fieldIssuesNameTheRefusal() async throws {
        let refusals = [
            Refusal(status: .unauthorized, code: "unauthenticated", issue: "device_key_invalid", expected: .keyInvalid),
            Refusal(status: .unauthorized, code: "unauthenticated", issue: "pin_invalid", expected: .wrongPin),
            Refusal(status: .tooManyRequests, code: "rate_limited", issue: "pin_locked", expected: .pinLocked),
            Refusal(status: .tooManyRequests, code: "rate_limited", issue: nil, expected: .tooManyAttempts),
            Refusal(status: .forbidden, code: "module_disabled", issue: nil, expected: .moduleOff)
        ]
        for refusal in refusals {
            let json = problem(refusal.status.code, refusal.code, issue: refusal.issue)
            let transport = DeviceTransport(refusal.status, json)
            await #expect(throws: refusal.expected) {
                _ = try await service(transport).switchUser(on: sharedDeviceIdentity, memberID: "m1", pin: "123456")
            }
        }
    }
}
