@testable import Demleme
import Foundation
import Testing

private let explanation = """
{"engine_version":"0.1.0","schema_version":1,"source":"engine",
 "metrics":[{"metric":"ibu","value":40.2,"unit":"IBU","precision":1,"inputs":[]}]}
"""

struct LivePhoneE51LoaderTests {
    @Test func loadMapsTheServerAnswer() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: explanation)])
        let loader = LivePhoneE51Loader(api: transport.api)
        let result = try await loader.load(recipeVersionID: "rv-1")

        #expect(result.engineVersion == "0.1.0")
        #expect(result.schemaVersion == 1)
        #expect(result.source == "engine")
        #expect(result.metrics == [PhoneMetricExplanation(metric: "ibu", value: 40.2, unit: "IBU", precision: 1)])
        let path = await transport.requests.last?.path
        #expect(path == "/v1/workspaces/ws-1/recipe-versions/rv-1/calculation-explanation")
    }

    @Test func serverErrorIsThrown() async {
        let transport = QueuedTransport([QueuedTransport.session(), QueuedTransport.problem(404)])
        let loader = LivePhoneE51Loader(api: transport.api)

        await #expect(throws: (any Error).self) {
            _ = try await loader.load(recipeVersionID: "rv-1")
        }
    }
}
