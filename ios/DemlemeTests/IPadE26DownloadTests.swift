@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// E26: the download of the file of a finished report run.
struct IPadE26DownloadTests {
    @Test @MainActor func downloadReadsTheSignedLinkIntoAFile() async throws {
        let transport = DownloadTransport()
        let files = StubFileFetcher(result: .success(Data("a,b".utf8)))
        let store = await makeDownloadStore(transport, files: files)

        await store.download()

        let file = try #require(store.runFile)
        #expect(file.url.lastPathComponent == "def-1.csv")
        #expect(try Data(contentsOf: file.url) == Data("a,b".utf8))
        #expect(await files.urls.map(\.absoluteString) == ["https://files.example.test/x?sig=abc"])
        #expect(await transport.paths.last?.hasSuffix("/report-runs/\(DownloadTransport.runID)") == true)
        #expect(!store.downloadFailed)
        store.discardFile()
        #expect(!FileManager.default.fileExists(atPath: file.url.path))
    }

    @Test @MainActor func refusedDownloadShowsThePermissionState() async {
        let files = StubFileFetcher(result: .success(Data()))
        let store = await makeDownloadStore(DownloadTransport(getStatus: 403), files: files)

        await store.download()

        #expect(store.permissionDenied)
        #expect(store.downloadFailed)
        #expect(store.runFile == nil)
        #expect(await files.urls.isEmpty)
    }

    @Test @MainActor func failedFileReadShowsAnError() async {
        let files = StubFileFetcher(result: .failure(URLError(.badServerResponse)))
        let store = await makeDownloadStore(DownloadTransport(), files: files)

        await store.download()

        #expect(store.downloadFailed)
        #expect(!store.permissionDenied)
        #expect(store.runFile == nil)
    }

    @Test(arguments: KatalogLocale.allCases) func downloadTextsExist(locale: KatalogLocale) {
        for key in ["e26.run.download", "e26.run.downloading", "e26.run.download_failed", "e26.run.share"] {
            #expect(UiText.text(key, locale: locale) != key)
        }
    }

    @MainActor
    private func makeDownloadStore(
        _ transport: DownloadTransport, files: StubFileFetcher
    ) async -> IPadE26ReportsStore {
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        let store = IPadE26ReportsStore(service: LiveIPadE26ReportsService(api: api), files: files)
        await store.runReport(ReportDefinition(id: "def-1", title: "Batches", kind: "export", formats: ["csv"]))
        return store
    }
}

private actor StubFileFetcher: FileFetching {
    private(set) var urls: [URL] = []
    private let result: Result<Data, URLError>

    init(result: Result<Data, URLError>) {
        self.result = result
    }

    func data(from url: URL) async throws -> Data {
        urls.append(url)
        return try result.get()
    }
}

/// Answers the session, the run create and the run read with a finished file.
private actor DownloadTransport: ClientTransport {
    static let runID = "0192f1c0-7a3b-7000-8000-000000000005"
    private(set) var paths: [String] = []
    private let getStatus: Int

    init(getStatus: Int = 200) {
        self.getStatus = getStatus
    }

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let path = request.path ?? ""
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(Self.session))
        }
        paths.append(path)
        if request.method == .post {
            response.status = .accepted
        } else if getStatus != 200 {
            response.status = .init(code: getStatus)
            response.headerFields[.contentType] = "application/problem+json"
            return (response, HTTPBody(#"{"code":"forbidden","status":403,"request_id":"req-1"}"#))
        }
        return (response, HTTPBody(Self.run))
    }

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brewery",
    "region":"us","status":"active","permissions":["report.view"],"shares":[]}]}
    """

    private static let run = """
    {"id":"0192f1c0-7a3b-7000-8000-000000000005","definition_id":"def-1","format":"csv","status":"done",
    "created_at":"2026-11-21T10:00:00Z","size_bytes":3,"expires_at":"2026-11-28T10:00:00Z",
    "download":{"url":"https://files.example.test/x?sig=abc","expires_at":"2026-11-21T10:30:00Z"}}
    """
}
