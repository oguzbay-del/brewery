@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Records every request and answers with a fixed response.
private actor MockTransport: ClientTransport {
    private(set) var requests: [HTTPRequest] = []
    private let status: HTTPResponse.Status
    private let contentType: String
    private let body: String
    private let responseHeaders: [HTTPField.Name: String]

    init(
        status: HTTPResponse.Status = .ok,
        contentType: String = "application/json",
        body: String = "{}",
        responseHeaders: [HTTPField.Name: String] = [:]
    ) {
        self.status = status
        self.contentType = contentType
        self.body = body
        self.responseHeaders = responseHeaders
    }

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        requests.append(request)
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = contentType
        for (name, value) in responseHeaders {
            response.headerFields[name] = value
        }
        return (response, HTTPBody(body))
    }
}

private let baseURL = URL(string: "https://api.example.test")!
private let requestIdName = HTTPField.Name("X-Request-Id")!
private let idempotencyKeyName = HTTPField.Name("Idempotency-Key")!
private let ifMatchName = HTTPField.Name("If-Match")!

/// Sends one request through the middleware into the mock transport.
private func send(through transport: MockTransport) async throws -> HTTPResponse {
    let middleware = APIHeadersMiddleware(languageProvider: { "tr-TR" })
    let request = HTTPRequest(method: .get, scheme: nil, authority: nil, path: "/healthz")
    let (response, _) = try await middleware.intercept(
        request, body: nil, baseURL: baseURL, operationID: "health_check"
    ) { request, body, baseURL in
        try await transport.send(request, body: body, baseURL: baseURL, operationID: "health_check")
    }
    return response
}

private enum CaptureTestError: Error {
    case noData
}

struct APIClientTests {
    @Test func everyRequestHasItsOwnRequestId() async throws {
        let transport = MockTransport()
        _ = try await send(through: transport)
        _ = try await send(through: transport)
        let ids = await transport.requests.compactMap { $0.headerFields[requestIdName] }
        #expect(ids.count == 2)
        #expect(Set(ids).count == 2)
        for id in ids {
            #expect(UUID(uuidString: id) != nil)
            #expect(id.dropFirst(14).first == "4", "UUID version 4")
        }
    }

    @Test func acceptLanguageComesFromTheLocale() async throws {
        let transport = MockTransport()
        _ = try await send(through: transport)
        let request = try #require(await transport.requests.first)
        #expect(request.headerFields[.acceptLanguage] == "tr-TR")
    }

    @Test func optionalHeadersAreAbsentByDefault() async throws {
        let transport = MockTransport()
        _ = try await send(through: transport)
        let request = try #require(await transport.requests.first)
        #expect(request.headerFields[idempotencyKeyName] == nil)
        #expect(request.headerFields[ifMatchName] == nil)
    }

    @Test func optionalHeadersAreSentWhenGiven() async throws {
        let transport = MockTransport()
        _ = try await APIClient.withHeaders(idempotencyKey: "key-1", ifMatch: "\"v3\"") {
            try await send(through: transport)
        }
        let request = try #require(await transport.requests.first)
        #expect(request.headerFields[idempotencyKeyName] == "key-1")
        #expect(request.headerFields[ifMatchName] == "\"v3\"")
        // The values do not leak to the next request.
        _ = try await send(through: transport)
        let second = try #require(await transport.requests.last)
        #expect(second.headerFields[idempotencyKeyName] == nil)
    }

    @Test func problemBodyBecomesApiError() async throws {
        let body = """
        {"type":"/errors/module_disabled","title":"Module disabled","status":403,\
        "code":"module_disabled","request_id":"req-1"}
        """
        let transport = MockTransport(status: .forbidden, contentType: "application/problem+json", body: body)
        do {
            _ = try await send(through: transport)
            Issue.record("expected APIError")
        } catch let error as APIError {
            #expect(error.code == "module_disabled")
            #expect(error.status == 403)
            #expect(error.requestId == "req-1")
        }
    }

    @Test func requestIdFallsBackToResponseHeader() async throws {
        let body = #"{"type":"/errors/internal","title":"x","status":500,"code":"internal"}"#
        let transport = MockTransport(
            status: .internalServerError,
            body: body,
            responseHeaders: [requestIdName: "hdr-9"]
        )
        do {
            _ = try await send(through: transport)
            Issue.record("expected APIError")
        } catch let error as APIError {
            #expect(error.requestId == "hdr-9")
        }
    }

    @Test func htmlErrorBodyBecomesUnexpected() async throws {
        let transport = MockTransport(
            status: .internalServerError,
            contentType: "text/html",
            body: "<html><body>Bad gateway</body></html>"
        )
        do {
            _ = try await send(through: transport)
            Issue.record("expected APIError")
        } catch let error as APIError {
            #expect(error == .unexpected(status: 500))
        }
    }

    @Test func successResponseIsPassedThrough() async throws {
        let transport = MockTransport()
        let response = try await send(through: transport)
        #expect(response.status == .ok)
    }

    @Test func captureDataReturnsTheRawBody() async throws {
        let body = #"{"items":[]}"#
        let transport = MockTransport(body: body)
        let data = try await APIClient.captureData(orThrow: CaptureTestError.noData) {
            _ = try await send(through: transport)
        }
        #expect(data == Data(body.utf8))
    }

    @Test func captureDataThrowsTheGivenErrorWithoutData() async {
        await #expect(throws: CaptureTestError.noData) {
            _ = try await APIClient.captureData(orThrow: CaptureTestError.noData) {
                let (response, _) = try await APIHeadersMiddleware().intercept(
                    HTTPRequest(method: .get, scheme: nil, authority: nil, path: "/healthz"),
                    body: nil, baseURL: baseURL, operationID: "health_check"
                ) { _, _, _ in (HTTPResponse(status: .noContent), nil) }
                #expect(response.status == .noContent)
            }
        }
    }

    @Test func captureDataKeepsTheErrorOfTheOperation() async {
        let transport = MockTransport(status: .internalServerError, contentType: "text/html", body: "x")
        await #expect(throws: APIError.unexpected(status: 500)) {
            _ = try await APIClient.captureData(orThrow: CaptureTestError.noData) {
                _ = try await send(through: transport)
            }
        }
    }

    @Test func baseURLComesFromInfoDictionary() throws {
        let url = try APIConfiguration.baseURL(infoDictionary: ["GRISTORA_API_BASE_URL": "https://api.example.test"])
        #expect(url.host == "api.example.test")
        #expect(throws: APIConfiguration.ConfigurationError.missingBaseURL) {
            try APIConfiguration.baseURL(infoDictionary: [:])
        }
        #expect(throws: APIConfiguration.ConfigurationError.invalidBaseURL("not a url")) {
            try APIConfiguration.baseURL(infoDictionary: ["GRISTORA_API_BASE_URL": "not a url"])
        }
    }
}

// MARK: - Raw If-Match on E17, E27 and E31, and RFC 3339 dates (#1810)

/// Records every request with its operation and answers by path: the session for the
/// workspace, a lot with an `ETag` for `stock_lot_get`, and a fixed body for other calls.
private actor RoutingTransport: ClientTransport {
    struct Record: Sendable {
        let operationID: String
        let method: HTTPRequest.Method
        let ifMatch: String?
    }

    private(set) var records: [Record] = []
    private let body: String

    init(body: String) {
        self.body = body
    }

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        records.append(
            Record(operationID: operationID, method: request.method, ifMatch: request.headerFields[ifMatchName])
        )
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        let path = request.path ?? ""
        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(routingSessionJSON))
        }
        if operationID == "stock_lot_get" {
            response.headerFields[.eTag] = "\"3\""
            return (response, HTTPBody(routingLotJSON))
        }
        return (response, HTTPBody(body))
    }
}

private let routingWorkspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"

private let routingSessionJSON = """
{"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
"expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b",\
"step_up_at":null},\
"user":{"contact_email":"a@example.com","display_name":"A",\
"id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
"workspaces":[{"id":"\(routingWorkspaceID)","mode":"home","name":"Home","region":"us",\
"status":"active","permissions":["stock.move","ingredient.edit","batch.plan"],"shares":[]}]}
"""

/// Dates with fractional seconds, as the server sends them.
private let routingIngredientJSON = """
{"id":"0192f1c0-7a3b-7000-8000-0000000000d1","kind":"hop","name":"Citra","source":"user",\
"detail":{"alpha_acid":12.5},"created_at":"2026-12-22T10:00:00.123456Z",\
"updated_at":"2026-12-22T10:00:00.5Z","version":3}
"""

private let routingProfileJSON = """
{"id":"0192f1c0-7a3b-7000-8000-0000000000e1","name":"Ale","notes":"note","version":4,\
"created_at":"2026-12-22T10:00:00.123456Z","updated_at":"2026-12-22T10:00:00Z",\
"steps":[{"name":"Primary","temp_c":18.0,"duration_min":1440.0,"ramp_min":0.0}]}
"""

private let routingLotJSON = """
{"id":"0192f1c0-7a3b-7000-8000-0000000000f1",\
"ingredient_id":"0192f1c0-7a3b-7000-8000-0000000000d1","ingredient_name":"Citra",\
"ingredient_kind":"hop","lot_code":"L-1","unit":"kg","quantity":5.0,\
"created_at":"2026-12-22T10:00:00.123456Z","updated_at":"2026-12-22T10:00:00Z","version":3}
"""

private func routingAPI(_ transport: RoutingTransport) -> APIClient {
    APIClient(serverURL: baseURL, transport: transport)
}

struct APIClientRawIfMatchTests {
    @Test func e17IngredientUpdateSendsRawIfMatch() async throws {
        let transport = RoutingTransport(body: routingIngredientJSON)
        let service = LiveIPadE17IngredientDetailService(api: routingAPI(transport))
        let ingredient = try IPadE17IngredientResponse.decode(Data(routingIngredientJSON.utf8))

        let saved = try await service.update(ingredient, name: "Citra")

        #expect(saved.name == "Citra")
        let record = try #require(await transport.records.last)
        #expect(record.operationID == "ingredient_update")
        #expect(record.ifMatch == "\"3\"")
        #expect(record.ifMatch?.contains("%") == false)
    }

    @Test func e27ProfileUpdateSendsRawIfMatch() async throws {
        let transport = RoutingTransport(body: routingProfileJSON)
        let service = LiveFermentationProfileService(api: routingAPI(transport))

        _ = try await service.update(
            id: "0192f1c0-7a3b-7000-8000-0000000000e1",
            FermentationProfileUpdateInput(name: "Ale", notes: nil, steps: [], version: 3)
        )

        let record = try #require(await transport.records.last)
        #expect(record.operationID == "fermentation_profiles_update")
        #expect(record.ifMatch == "\"3\"")
        #expect(record.ifMatch?.contains("%") == false)
    }

    @Test func e31LotUpdateSendsTheLotETagRaw() async throws {
        let transport = RoutingTransport(body: routingLotJSON)
        let service = LiveIPadE31ReceivingService(api: routingAPI(transport))

        _ = try await service.updateLot(
            LotUpdateDraft(lotID: "0192f1c0-7a3b-7000-8000-0000000000f1", note: "new label")
        )

        let records = await transport.records
        let read = try #require(records.last(where: { $0.operationID == "stock_lot_get" }))
        #expect(read.ifMatch == nil)
        let write = try #require(records.last)
        #expect(write.operationID == "stock_lot_update")
        #expect(write.method == .patch)
        #expect(write.ifMatch == "\"3\"")
        #expect(write.ifMatch?.contains("%") == false)
    }

    @Test func generatedClientDecodesDatesWithAndWithoutFractionalSeconds() async throws {
        let transport = RoutingTransport(body: routingLotJSON)
        let output = try await routingAPI(transport).client.stock_lot_get(
            .init(path: .init(workspace_id: routingWorkspaceID, id: "0192f1c0-7a3b-7000-8000-0000000000f1"))
        )
        guard case let .ok(ok) = output else {
            Issue.record("expected 200")
            return
        }
        let lot = try ok.body.json
        let whole = try #require(ISO8601DateFormatter().date(from: "2026-12-22T10:00:00Z"))
        #expect(abs(lot.created_at.timeIntervalSince(whole) - 0.123456) < 0.000_01)
        #expect(lot.updated_at == whole)
    }
}

struct RFC3339DateTranscoderTests {
    private let transcoder = RFC3339DateTranscoder()

    @Test func decodesWithFractionalSeconds() throws {
        let whole = try #require(ISO8601DateFormatter().date(from: "2026-12-22T10:00:00Z"))
        let date = try transcoder.decode("2026-12-22T10:00:00.123456Z")
        #expect(abs(date.timeIntervalSince(whole) - 0.123456) < 0.000_01)
    }

    @Test func decodesWithoutFractionalSeconds() throws {
        let whole = try #require(ISO8601DateFormatter().date(from: "2026-12-22T10:00:00Z"))
        #expect(try transcoder.decode("2026-12-22T10:00:00Z") == whole)
    }

    @Test func decodesAnOffsetWithFractionalSeconds() throws {
        let whole = try #require(ISO8601DateFormatter().date(from: "2026-12-22T07:00:00Z"))
        let date = try transcoder.decode("2026-12-22T10:00:00.25+03:00")
        #expect(abs(date.timeIntervalSince(whole) - 0.25) < 0.000_01)
    }

    @Test func decodesLowerCaseSeparators() throws {
        let whole = try #require(ISO8601DateFormatter().date(from: "2026-12-22T10:00:00Z"))
        let date = try transcoder.decode("2026-12-22t10:00:00.5z")
        #expect(abs(date.timeIntervalSince(whole) - 0.5) < 0.000_01)
    }

    @Test func sharedFormattersWorkFromManyTasks() async throws {
        let whole = try #require(ISO8601DateFormatter().date(from: "2026-12-22T10:00:00Z"))
        let dates = try await withThrowingTaskGroup(of: Date.self) { group in
            for index in 0 ..< 200 {
                let second = String(format: "%02d", index % 60)
                group.addTask {
                    try RFC3339DateTranscoder().decode("2026-12-22T10:00:\(second).25Z")
                }
            }
            var all: [Date] = []
            for try await date in group { all.append(date) }
            return all
        }
        #expect(dates.count == 200)
        #expect(dates.allSatisfy { $0 >= whole && $0 < whole.addingTimeInterval(60) })
    }

    @Test func refusesAValueThatIsNotADate() {
        #expect(throws: (any Error).self) {
            try transcoder.decode("not a date")
        }
    }

    @Test func encodedValueDecodesAgain() throws {
        let date = try transcoder.decode("2026-12-22T10:00:00.125Z")
        let text = try transcoder.encode(date)
        #expect(text == "2026-12-22T10:00:00.125Z")
        #expect(try transcoder.decode(text) == date)
    }
}

struct RFC3339DecodingStrategyTests {
    private struct Stamp: Decodable {
        let at: Date
    }

    @Test func capturedBodyDecodesBothForms() throws {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .rfc3339
        let whole = try #require(ISO8601DateFormatter().date(from: "2026-12-22T10:00:00Z"))
        let plain = try decoder.decode(Stamp.self, from: Data(#"{"at":"2026-12-22T10:00:00Z"}"#.utf8))
        let fractional = try decoder.decode(Stamp.self, from: Data(#"{"at":"2026-12-22T10:00:00.123456Z"}"#.utf8))
        #expect(plain.at == whole)
        #expect(abs(fractional.at.timeIntervalSince(whole) - 0.123456) < 0.000_01)
    }
}
