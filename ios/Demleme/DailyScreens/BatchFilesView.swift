import QuickLook
import SwiftUI

/// Where the files of a batch come from.
enum BatchFileSource: String, CaseIterable, Identifiable, Sendable {
    /// The attached photos and files (E15).
    case photos
    /// The scanned brew sheets (E05).
    case scans

    var id: String { rawValue }
}

/// One uploaded file of a batch (`attachment_list` or `scanned_document_list`).
struct BatchFile: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let contentType: String
    let createdAt: String
    /// Only an attachment has a caption.
    let caption: String?

    func title(_ source: BatchFileSource, locale: KatalogLocale = .device) -> String {
        caption?.nonEmpty ?? RecordText.text("batch_files.\(source.rawValue)_item", locale: locale)
    }

    /// The file name for the preview. The extension selects the viewer.
    var fileName: String {
        let extensions = [
            "application/pdf": "pdf", "image/heic": "heic", "image/jpeg": "jpg",
            "image/png": "png", "image/webp": "webp",
        ]
        guard let suffix = extensions[contentType] else { return id }
        return "\(id).\(suffix)"
    }
}

struct BatchFiles: Equatable, Sendable {
    let photos: [BatchFile]
    let scans: [BatchFile]

    func items(_ source: BatchFileSource) -> [BatchFile] {
        source == .photos ? photos : scans
    }
}

protocol BatchFilesService: Sendable {
    func files(batchID: String) async throws -> BatchFiles
    /// The bytes of one file. The link is short lived, so each call asks for a new one.
    func data(_ source: BatchFileSource, fileID: String) async throws -> Data
}

struct LiveBatchFilesService: BatchFilesService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var fetcher: any FileFetching = URLSessionFileFetcher()

    func files(batchID: String) async throws -> BatchFiles {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        let photos = try await RecordPages.all(BatchFile.self) { cursor in
            let output = try await api.client.attachment_list(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(record_kind: "batch", record_id: batchID, limit: 200, cursor: cursor)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let scans = try await RecordPages.all(BatchFile.self) { cursor in
            let output = try await api.client.scanned_document_list(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(batch_id: batchID, limit: 200, cursor: cursor)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return BatchFiles(photos: photos, scans: scans)
    }

    func data(_ source: BatchFileSource, fileID: String) async throws -> Data {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        let answer = try await PhoneLiveRead.capture {
            switch source {
            case .photos:
                let output = try await api.client.attachment_download(
                    .init(path: .init(workspace_id: workspaceID, id: fileID))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .scans:
                let output = try await api.client.scanned_document_download(
                    .init(path: .init(workspace_id: workspaceID, id: fileID))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
        guard let link = try PhoneLiveRead.object(answer)["url"] as? String, let url = URL(string: link) else {
            throw PhoneLiveAdapterError.unreadableResponse
        }
        return try await fetcher.data(from: url)
    }
}

/// E15 and E05: the photos and the scanned brew sheets of a batch. A file can have 25 MB, so the
/// list shows no picture; the user opens each file.
struct BatchFilesView: View {
    let service: any BatchFilesService
    let batchID: String

    @State private var loader = RecordLoader<BatchFiles>()
    /// The file that the app reads now.
    @State private var openingID: String?
    @State private var opened: ExportFile?
    @State private var openFailure: String?

    var body: some View {
        DailyLoadView(load: loader.load, retry: { Task { await load() } }, content: { list($0) })
            .navigationTitle(RecordText.text("batch_files.photos_title"))
            .navigationBarTitleDisplayMode(.inline)
            .background(DemlemeColor.bg)
            .task { await load() }
            .quickLookPreview(previewURL)
            .accessibilityIdentifier("batch.files")
    }

    private var previewURL: Binding<URL?> {
        Binding(
            get: { opened?.url },
            set: { if $0 == nil { closePreview() } }
        )
    }

    private func list(_ files: BatchFiles) -> some View {
        List {
            if let openFailure {
                Callout(tone: .error, title: openFailure)
            }
            ForEach(BatchFileSource.allCases) { source in
                Section(RecordText.text("batch_files.\(source.rawValue)_title")) {
                    if files.items(source).isEmpty {
                        Text(RecordText.text("batch_files.\(source.rawValue)_empty"))
                            .foregroundStyle(DemlemeColor.label2)
                    }
                    ForEach(files.items(source)) { file in
                        row(file, source: source)
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .refreshable { await load() }
    }

    private func row(_ file: BatchFile, source: BatchFileSource) -> some View {
        Button {
            Task { await open(file, source: source) }
        } label: {
            HStack(spacing: DemlemeMetric.space3) {
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(file.title(source))
                        .foregroundStyle(DemlemeColor.label)
                    Text(PhoneLiveRead.dateTime(file.createdAt) ?? file.createdAt)
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
                Spacer(minLength: 0)
                if openingID == file.id {
                    ProgressView()
                        .accessibilityLabel(RecordText.text("batch_files.opening"))
                } else {
                    Image(systemName: "eye")
                        .foregroundStyle(DemlemeColor.tint)
                        .accessibilityHidden(true)
                }
            }
            .contentShape(Rectangle())
        }
        .disabled(openingID != nil)
        .accessibilityIdentifier("batch.files.\(file.id)")
    }

    private func load() async {
        let service = service
        let batchID = batchID
        await loader.run { try await service.files(batchID: batchID) }
    }

    private func open(_ file: BatchFile, source: BatchFileSource) async {
        guard openingID == nil else { return }
        openingID = file.id
        openFailure = nil
        defer { openingID = nil }
        do {
            let data = try await service.data(source, fileID: file.id)
            closePreview()
            opened = try ExportFile.write(data, name: file.fileName)
        } catch {
            openFailure = APIError.unwrap(error)?.status == 403
                ? UiText.text("daily.denied")
                : RecordText.text("batch_files.open_error")
        }
    }

    /// Removes the temporary copy of the file.
    private func closePreview() {
        opened?.remove()
        opened = nil
    }
}
