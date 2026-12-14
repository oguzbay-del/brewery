@testable import Demleme
import Foundation
import Testing

struct IPadE01E10ServicePaperTests {
    @Test func paperScreenListsScannedDocumentsOnly() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.overview(.e05)
        #expect(snapshot.sections.count == 1)
        #expect(snapshot.sections.first?.title == IPadText.section(.documents))
        let operations = Set(await transport.operations).subtracting(["me_session_get"])
        #expect(operations == Set(["scanned_document_list"]))
        let paths = await transport.paths
        #expect(paths.contains { $0.contains("/scanned-documents") })
    }

    @Test func scannedDocumentDetailProjectsPaperFields() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.detail(.e05, recordID: "record-1")
        let record = snapshot.sections.first?.records.first
        #expect(snapshot.sections.count == 1)
        #expect(snapshot.sections.first?.title == IPadText.section(.documents))
        #expect(record?.id == "record-1")
        #expect(record?.fields.contains {
            $0.label == IPadText.fieldLabel("form_type") && $0.value == "brew_log"
        } == true)
        #expect(record?.fields.contains {
            $0.label == IPadText.fieldLabel("content_type") && $0.value == "application/pdf"
        } == true)
        #expect(record?.fields.contains {
            $0.label == IPadText.fieldLabel("sha256") && $0.value == "00"
        } == true)
        #expect(record?.fields.contains {
            $0.label == IPadText.fieldLabel("legal_hold")
                && $0.value == IPadText.boolean(false)
        } == true)
    }
}
