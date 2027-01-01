@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor MoveTransport: ClientTransport {
    private(set) var paths: [String] = []
    private(set) var bodies: [String] = []
    private let status: HTTPResponse.Status

    init(status: HTTPResponse.Status = .created) {
        self.status = status
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if operationID == "me_session_get" { return (response, HTTPBody(session)) }
        if operationID == "vessels_list" { return (response, HTTPBody(#"{"items":[],"next_cursor":null}"#)) }
        paths.append(request.path ?? "")
        if let body {
            bodies.append(try await String(collecting: body, upTo: 1 << 16))
        }
        response.status = status
        if status == .created { return (response, HTTPBody(moved)) }
        response.headerFields[.contentType] = "application/problem+json"
        let code = status == .forbidden ? "forbidden" : "conflict"
        return (response, HTTPBody(#"{"code":"\#(code)","status":\#(status.code),"title":"Refused"}"#))
    }

    private var session: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brew",\
        "region":"us","status":"active","permissions":["batch.record"],"shares":[]}]}
        """
    }

    private var moved: String {
        """
        {"transfer_id":"0192f1c0-7a3b-7000-8000-000000000001","loss_l":0.5,\
        "source":{"vessel_id":"0192f1c0-7a3b-7000-8000-000000000002","remaining_volume_l":4.5},\
        "target":{"vessel_id":"0192f1c0-7a3b-7000-8000-000000000003","volume_l":15.0,"batch_ids":[]}}
        """
    }
}

struct IPadE39VesselLossTests {
    private let english = Locale(identifier: "en_US")

    private func makeService(_ transport: MoveTransport) throws -> LiveIPadE39VesselMoveService {
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport
        )
        return LiveIPadE39VesselMoveService(api: api, retryKeys: RetryKeys())
    }

    private func request(lossL: Double?) -> IPadE39VesselMoveRequest {
        IPadE39VesselMoveRequest(
            fromVesselID: "0192f1c0-7a3b-7000-8000-000000000002",
            toVesselID: "0192f1c0-7a3b-7000-8000-000000000003",
            amountL: 15,
            lossL: lossL
        )
    }

    @Test("The loss field accepts 0 to the moved volume")
    func lossField() {
        #expect(IPadE39VesselLoss("  ", amountL: 15, locale: english) == .empty)
        #expect(IPadE39VesselLoss("0", amountL: 15, locale: english) == .value(0))
        #expect(IPadE39VesselLoss("15", amountL: 15, locale: english) == .value(15))
        #expect(IPadE39VesselLoss("15.1", amountL: 15, locale: english) == .invalid)
        #expect(IPadE39VesselLoss("-1", amountL: 15, locale: english) == .invalid)
        #expect(IPadE39VesselLoss("abc", amountL: nil, locale: english) == .invalid)
    }

    @Test("A loss goes to the server as loss_l")
    func sendsLoss() async throws {
        let transport = MoveTransport()
        _ = try await makeService(transport).transfer(request(lossL: 0.5), occurredAt: Date(timeIntervalSince1970: 0))

        let path = try #require(await transport.paths.first)
        #expect(path.hasSuffix("/vessels/0192f1c0-7a3b-7000-8000-000000000002/transfers"))
        let body = try #require(await transport.bodies.first)
        #expect(body.contains("\"loss_l\""))
        #expect(body.contains("\"volume_l\""))
    }

    @Test("An empty loss field sends no loss_l")
    func sendsNoLoss() async throws {
        let transport = MoveTransport()
        _ = try await makeService(transport).transfer(request(lossL: nil), occurredAt: Date(timeIntervalSince1970: 0))

        let body = try #require(await transport.bodies.first)
        #expect(!body.contains("loss_l"))
    }

    @Test("A refused movement keeps its status", arguments: [HTTPResponse.Status.forbidden, .conflict])
    func refused(status: HTTPResponse.Status) async throws {
        let service = try makeService(MoveTransport(status: status))

        await #expect {
            try await service.transfer(request(lossL: 0.5), occurredAt: Date(timeIntervalSince1970: 0))
        } throws: { error in
            (error as? TankWriteFailure)?.status == status.code
        }
    }
}
