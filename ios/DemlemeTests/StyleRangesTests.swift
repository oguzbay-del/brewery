import Foundation
import Testing

@testable import Demleme

@MainActor
struct StyleRangesTests {
    private static let fit = IPadStyleFit(
        styleID: "s1",
        recipeVersionID: "v1",
        metrics: [IPadStyleFitMetric(key: "og", value: 1.05, min: 1.04, max: 1.06, status: .within)],
        withinCount: 1
    )

    @Test("A version without a style sends no request")
    func noStyle() async {
        let state = await StyleRangesState.load(styleID: nil) { _ in
            Issue.record("No request is expected")
            return Self.fit
        }
        #expect(state == .noStyle)
    }

    @Test("The server metrics show as they are")
    func ready() async {
        let state = await StyleRangesState.load(styleID: "s1") { _ in Self.fit }
        #expect(state == .ready(Self.fit))
    }

    @Test("404 means no comparison; other errors fail")
    func errors() async {
        let notFound = await StyleRangesState.load(styleID: "s1") { _ in
            throw APIError.unexpected(status: 404)
        }
        let server = await StyleRangesState.load(styleID: "s1") { _ in
            throw APIError.unexpected(status: 500)
        }
        #expect(notFound == .unavailable)
        #expect(server == .failed)
    }

    @Test("The version decodes style_id")
    func decodesStyle() throws {
        let data = Data(#"{"id":"v1","status":"draft","style_id":"s1"}"#.utf8)
        let version = try RecipeVersionDocument.decode(data, etag: nil)
        #expect(version.styleID == "s1")
    }

    @Test("Each status has a word in both languages", arguments: [IPadStyleFitStatus.below, .within, .above])
    func statusWords(status: IPadStyleFitStatus) {
        #expect(StyleRangesText.status(status, locale: .tr) != StyleRangesText.status(status, locale: .en))
        #expect(!StyleRangesText.icon(status).isEmpty)
    }
}
