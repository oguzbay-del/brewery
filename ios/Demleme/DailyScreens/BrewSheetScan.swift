import CryptoKit
import Observation
import SwiftUI
import VisionKit

/// Sends the file of a scanned document to the object store URL that the server gave.
protocol DocumentUploading: Sendable {
    func put(_ data: Data, to url: URL, headers: [String: String]) async throws
}

struct URLSessionDocumentUploader: DocumentUploading {
    func put(_ data: Data, to url: URL, headers: [String: String]) async throws {
        var request = URLRequest(url: url)
        request.httpMethod = "PUT"
        for (name, value) in headers {
            request.setValue(value, forHTTPHeaderField: name)
        }
        let (_, response) = try await URLSession.shared.upload(for: request, from: data)
        guard let status = (response as? HTTPURLResponse)?.statusCode, (200..<300).contains(status) else {
            throw URLError(.badServerResponse)
        }
    }
}

/// `scanned_document_create`, the upload, then `scanned_document_complete`.
struct LiveBrewSheetScanService: Sendable {
    let api: APIClient
    let workspace: WorkspaceResolver
    var uploader: any DocumentUploading = URLSessionDocumentUploader()

    static let formType = "brew_log"
    static let contentType = "image/jpeg"

    func upload(_ jpeg: Data, batchID: String) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let target = try await create(jpeg, batchID: batchID, workspaceID: workspaceID)
        try await uploader.put(jpeg, to: target.url, headers: target.headers)
        _ = try await PhoneLiveRead.capture {
            let output = try await api.client.scanned_document_complete(
                .init(path: .init(workspace_id: workspaceID, id: target.documentID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    private struct Target {
        let documentID: String
        let url: URL
        let headers: [String: String]
    }

    private func create(_ jpeg: Data, batchID: String, workspaceID: String) async throws -> Target {
        let body = Components.Schemas.NewScannedDocument(
            batch_id: batchID,
            content_type: Self.contentType,
            form_type: Self.formType,
            sha256: Self.hexDigest(jpeg),
            size_bytes: Int64(jpeg.count)
        )
        let key = UUID().uuidString.lowercased()
        let data = try await PhoneLiveRead.capture {
            let output = try await APIClient.withHeaders(idempotencyKey: key) {
                try await api.client.scanned_document_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: key),
                        body: .json(body)
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
        let object = try PhoneLiveRead.object(data)
        let upload = object["upload"] as? [String: Any]
        guard let documentID = (object["document"] as? [String: Any])?["id"] as? String,
              let address = upload?["url"] as? String,
              let url = URL(string: address)
        else { throw PhoneLiveAdapterError.unreadableResponse }
        return Target(documentID: documentID, url: url, headers: upload?["headers"] as? [String: String] ?? [:])
    }

    static func hexDigest(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }
}

enum BrewSheetScanPhase: Equatable, Sendable {
    case idle
    case uploading
    case saved
    case failed
}

@MainActor
@Observable
final class BrewSheetScanStore {
    let batchID: String
    private(set) var phase = BrewSheetScanPhase.idle

    @ObservationIgnored private let service: LiveBrewSheetScanService

    init(service: LiveBrewSheetScanService, batchID: String) {
        self.service = service
        self.batchID = batchID
    }

    /// Each scanned page becomes one document.
    func save(_ pages: [Data]) async {
        guard !pages.isEmpty, phase != .uploading else { return }
        phase = .uploading
        do {
            for page in pages {
                try await service.upload(page, batchID: batchID)
            }
            phase = .saved
        } catch {
            phase = .failed
        }
    }
}

/// The system document camera. It gives one JPEG for each page.
struct DocumentCameraView: UIViewControllerRepresentable {
    let onFinish: @MainActor ([Data]) -> Void

    @MainActor static var isAvailable: Bool { VNDocumentCameraViewController.isSupported }

    func makeUIViewController(context: Context) -> VNDocumentCameraViewController {
        let controller = VNDocumentCameraViewController()
        controller.delegate = context.coordinator
        return controller
    }

    func updateUIViewController(_: VNDocumentCameraViewController, context _: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(onFinish: onFinish) }

    @MainActor
    final class Coordinator: NSObject, @preconcurrency VNDocumentCameraViewControllerDelegate {
        private let onFinish: @MainActor ([Data]) -> Void

        init(onFinish: @escaping @MainActor ([Data]) -> Void) {
            self.onFinish = onFinish
        }

        func documentCameraViewController(
            _: VNDocumentCameraViewController,
            didFinishWith scan: VNDocumentCameraScan
        ) {
            let pages = (0..<scan.pageCount).compactMap { scan.imageOfPage(at: $0).jpegData(compressionQuality: 0.8) }
            onFinish(pages)
        }

        func documentCameraViewControllerDidCancel(_: VNDocumentCameraViewController) {
            onFinish([])
        }

        func documentCameraViewController(_: VNDocumentCameraViewController, didFailWithError _: any Error) {
            onFinish([])
        }
    }
}
