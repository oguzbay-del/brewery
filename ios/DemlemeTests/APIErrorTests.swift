import Foundation
import OpenAPIRuntime
import Testing

@testable import Demleme

private struct UnrelatedError: Error {}

/// Tests for `APIError` mapping and recursive unwrap.
///
/// The `ClientError` cases use the public initializer of `swift-openapi-runtime`.
/// Optional parameters are left at their defaults so the tests do not depend on
/// `HTTPTypes` symbols being re-exported into the test target.
/// Linux cannot compile Swift. The macOS CI in `ios.yml` verifies compilation and the test result.
@Suite("APIError make")
struct APIErrorMakeTests {

    // MARK: - make(status:body:headerRequestId:)

    @Test("Full problem body keeps code, status, request id and title")
    func makeDecodesFullProblem() {
        let body = Data(#"{"code":"validation","status":422,"title":"Unprocessable","request_id":"req-body"}"#.utf8)
        let error = APIError.make(status: 422, body: body, headerRequestId: "req-header")

        #expect(error == .problem(code: "validation", status: 422, requestId: "req-body", title: "Unprocessable"))
        #expect(error.code == "validation")
        #expect(error.status == 422)
        #expect(error.requestId == "req-body")
    }

    @Test("Body status wins over the HTTP status")
    func makePrefersBodyStatus() {
        let body = Data(#"{"code":"conflict","status":409,"request_id":"r"}"#.utf8)
        let error = APIError.make(status: 200, body: body, headerRequestId: nil)

        #expect(error.status == 409)
        #expect(error == .problem(code: "conflict", status: 409, requestId: "r", title: nil))
    }

    @Test("Missing body status falls back to the HTTP status")
    func makeUsesHTTPStatusWhenBodyHasNone() {
        let body = Data(#"{"code":"not_found","request_id":"r"}"#.utf8)
        let error = APIError.make(status: 404, body: body, headerRequestId: nil)

        #expect(error == .problem(code: "not_found", status: 404, requestId: "r", title: nil))
    }

    @Test("Missing body request id falls back to the header")
    func makeUsesHeaderRequestIDWhenBodyHasNone() {
        let body = Data(#"{"code":"rate_limited","status":429}"#.utf8)
        let error = APIError.make(status: 429, body: body, headerRequestId: "req-header")

        #expect(error == .problem(code: "rate_limited", status: 429, requestId: "req-header", title: nil))
        #expect(error.requestId == "req-header")
    }

    @Test("Missing body status and request id use both fallbacks")
    func makeUsesBothFallbacks() {
        let body = Data(#"{"code":"teapot"}"#.utf8)
        let error = APIError.make(status: 418, body: body, headerRequestId: "h")

        #expect(error == .problem(code: "teapot", status: 418, requestId: "h", title: nil))
    }

    @Test("Empty body maps to unexpected")
    func makeEmptyBodyIsUnexpected() {
        let error = APIError.make(status: 502, body: Data(), headerRequestId: "req-header")

        #expect(error == .unexpected(status: 502))
        #expect(error.code == nil)
        #expect(error.status == 502)
        #expect(error.requestId == nil)
    }

    @Test("Non-problem body maps to unexpected")
    func makeNonProblemBodyIsUnexpected() {
        let body = Data("<html>bad gateway</html>".utf8)
        let error = APIError.make(status: 502, body: body, headerRequestId: "req-header")

        #expect(error == .unexpected(status: 502))
        #expect(error.code == nil)
    }

    @Test("Body without the required code maps to unexpected")
    func makeBodyWithoutCodeIsUnexpected() {
        let body = Data(#"{"status":500,"title":"Hata"}"#.utf8)
        let error = APIError.make(status: 500, body: body, headerRequestId: nil)

        #expect(error == .unexpected(status: 500))
    }
}

@Suite("APIError unwrap")
struct APIErrorUnwrapTests {

    @Test("unwrap returns a direct APIError")
    func unwrapReturnsDirectAPIError() {
        let original = APIError.problem(code: "conflict", status: 409, requestId: "r", title: "t")

        #expect(APIError.unwrap(original) == original)
    }

    @Test("unwrap returns nil for an unrelated error")
    func unwrapReturnsNilForUnrelatedError() {
        #expect(APIError.unwrap(UnrelatedError()) == nil)
    }

    @Test("unwrap looks inside a ClientError")
    func unwrapFindsAPIErrorInsideClientError() {
        let original = APIError.problem(code: "conflict", status: 409, requestId: "r", title: "t")

        #expect(APIError.unwrap(clientError(underlying: original)) == original)
    }

    @Test("unwrap looks through nested ClientError values")
    func unwrapFindsAPIErrorInsideNestedClientError() {
        let original = APIError.unexpected(status: 503)
        let nested = clientError(underlying: clientError(underlying: original))

        #expect(APIError.unwrap(nested) == original)
    }

    @Test("unwrap returns nil when a ClientError wraps an unrelated error")
    func unwrapReturnsNilForClientErrorWithUnrelatedError() {
        #expect(APIError.unwrap(clientError(underlying: UnrelatedError())) == nil)
    }

    // MARK: - Helpers

    private func clientError(underlying: any Error) -> ClientError {
        ClientError(
            operationID: "test",
            operationInput: (),
            baseURL: URL(string: "https://example.test") ?? URL(fileURLWithPath: "/"),
            causeDescription: "test failure",
            underlyingError: underlying
        )
    }
}
