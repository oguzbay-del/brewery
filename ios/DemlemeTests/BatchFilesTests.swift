@testable import Demleme
import Foundation
import HTTPTypes
import Testing

private actor StubFetcher: FileFetching {
    private(set) var urls: [URL] = []

    func data(from url: URL) async throws -> Data {
        urls.append(url)
        return Data("jpg".utf8)
    }
}

struct BatchFilesTests {
    private let photos = """
    {"items":[{"id":"a-1","content_type":"image/jpeg","created_at":"2026-12-01T09:00:00Z","caption":"Krausen"},\
    {"id":"a-2","content_type":"text/plain","created_at":"2026-12-02T09:00:00Z","caption":null}],"next_cursor":null}
    """
    private let scans = """
    {"items":[{"id":"s-1","content_type":"application/pdf","created_at":"2026-12-03T09:00:00Z"}]}
    """

    @Test("The list reads the attachments and the scans of the batch")
    func lists() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: photos), .init(body: scans)])
        let service = LiveBatchFilesService(api: transport.api, workspace: WorkspaceResolver(api: transport.api))
        let files = try await service.files(batchID: "b-1")

        #expect(files.items(.photos).map(\.fileName) == ["a-1.jpg", "a-2"])
        #expect(files.items(.scans).map(\.fileName) == ["s-1.pdf"])
        #expect(files.photos.first?.title(.photos, locale: .en) == "Krausen")
        #expect(files.photos.last?.title(.photos, locale: .en) == "Batch file")
        let paths = await transport.requests.map(\.path)
        #expect(paths[1].contains("record_kind=batch"))
        #expect(paths[1].contains("record_id=b-1"))
        #expect(paths[2].hasPrefix("/v1/workspaces/ws-1/scanned-documents?"))
        #expect(paths[2].contains("batch_id=b-1"))
    }

    @Test("A file is read from the short lived link")
    func download() async throws {
        let link = """
        {"url":"https://files.example.test/x?sig=abc","content_type":"image/jpeg","size_bytes":3,\
        "expires_at":"2026-12-31T09:00:00Z"}
        """
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: link)])
        let fetcher = StubFetcher()
        let service = LiveBatchFilesService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api), fetcher: fetcher
        )
        let data = try await service.data(.photos, fileID: "a-1")

        #expect(data == Data("jpg".utf8))
        #expect(await fetcher.urls.map(\.absoluteString) == ["https://files.example.test/x?sig=abc"])
        #expect(await transport.requests.last?.path == "/v1/workspaces/ws-1/attachments/a-1/download")
    }
}
