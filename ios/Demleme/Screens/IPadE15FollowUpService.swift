import Foundation
import Observation

/// The batch with its links and the two follow-up services of E15 (`pane-bs`).
struct IPadE15FollowUp: Sendable {
    let service: any IPadE15FollowUpService
    /// The start flow of E46, for "brew again".
    let batchStart: any BatchStartService
}

/// "Add photo" and "make draft change" of the batch summary.
protocol IPadE15FollowUpService: Sendable {
    func addPhoto(_ jpeg: Data, batchID: String) async throws
    /// Makes a recipe draft from the version of the batch. Returns the number of the new draft.
    func createDraft(recipeID: String, fromVersionID: String) async throws -> Int
}

enum IPadE15FollowUpError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

/// `attachment_create`, the upload, `attachment_complete`; and `recipe_version_create`.
struct LiveIPadE15FollowUpService: IPadE15FollowUpService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var uploader: any DocumentUploading = URLSessionDocumentUploader()
    var retryKeys: RetryKeys = .shared

    static let photoType = "image/jpeg"

    func addPhoto(_ jpeg: Data, batchID: String) async throws {
        _ = try await uploadPhoto(jpeg, recordKind: "batch", recordID: batchID)
    }

    /// Stores a JPEG photo of one record. Returns the id of the attachment.
    func uploadPhoto(_ jpeg: Data, recordKind: String, recordID: String) async throws -> String {
        let workspaceID = try await requireWorkspace()
        let target = try await createPhoto(jpeg, recordKind: recordKind, recordID: recordID, workspaceID: workspaceID)
        try await uploader.put(jpeg, to: target.url, headers: target.headers)
        _ = try await PhoneLiveRead.capture {
            let output = try await api.client.attachment_complete(
                .init(path: .init(workspace_id: workspaceID, id: target.attachmentID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return target.attachmentID
    }

    func createDraft(recipeID: String, fromVersionID: String) async throws -> Int {
        let workspaceID = try await requireWorkspace()
        let body = Components.Schemas.NewDraft(from_version_id: fromVersionID)
        let signature = try RetryKeys.Signature(
            operation: "recipe_version_create",
            workspaceID: workspaceID,
            ids: ["recipe_id": recipeID],
            body: body
        )
        let api = api
        let data: Data = try await retryKeys.perform(signature) { key in
            try await PhoneLiveRead.capture {
                let output = try await APIClient.withHeaders(idempotencyKey: key) {
                    try await api.client.recipe_version_create(
                        .init(
                            path: .init(workspace_id: workspaceID, id: recipeID),
                            headers: .init(Idempotency_hyphen_Key: key),
                            body: .json(body)
                        )
                    )
                }
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
        guard let number = try PhoneLiveRead.object(data)["number"] as? Int else {
            throw IPadE15FollowUpError.unreadableResponse
        }
        return number
    }

    private struct Target {
        let attachmentID: String
        let url: URL
        let headers: [String: String]
    }

    private func createPhoto(
        _ jpeg: Data,
        recordKind: String,
        recordID: String,
        workspaceID: String
    ) async throws -> Target {
        let body = Components.Schemas.NewAttachment(
            content_type: Self.photoType,
            kind: "photo",
            record_id: recordID,
            record_kind: recordKind,
            sha256: LiveBrewSheetScanService.hexDigest(jpeg),
            size_bytes: Int64(jpeg.count)
        )
        let signature = try RetryKeys.Signature(operation: "attachment_create", workspaceID: workspaceID, body: body)
        let api = api
        let data: Data
        do {
            data = try await retryKeys.perform(signature) { key in
                try await PhoneLiveRead.capture {
                    let output = try await APIClient.withHeaders(idempotencyKey: key) {
                        try await api.client.attachment_create(
                            .init(
                                path: .init(workspace_id: workspaceID),
                                headers: .init(Idempotency_hyphen_Key: key),
                                body: .json(body)
                            )
                        )
                    }
                    guard case .created = output else { throw APIError.unexpected(status: 0) }
                }
            }
        } catch {
            // The first answer, with the upload address, is lost. A next try makes a new record.
            if APIError.isAlreadySaved(error) { retryKeys.finish(signature) }
            throw error
        }
        let object = try PhoneLiveRead.object(data)
        let upload = object["upload"] as? [String: Any]
        guard let attachmentID = (object["attachment"] as? [String: Any])?["id"] as? String,
              let address = upload?["url"] as? String,
              let url = URL(string: address)
        else { throw IPadE15FollowUpError.unreadableResponse }
        let headers = upload?["headers"] as? [String: String] ?? [:]
        return Target(attachmentID: attachmentID, url: url, headers: headers)
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE15FollowUpError.noWorkspace
        }
        return workspaceID
    }
}

enum IPadE15FollowUpNotice: Equatable, Sendable {
    case photoSaved
    case draftCreated(number: Int)
    /// `409`: the recipe has an open draft, or it is locked.
    case draftRefused
    case forbidden
    case failed

    var isError: Bool {
        switch self {
        case .photoSaved, .draftCreated: false
        case .draftRefused, .forbidden, .failed: true
        }
    }

    func text(locale: KatalogLocale = .device) -> String {
        switch self {
        case .photoSaved: UiText.text("ipad.e15.photo_saved", locale: locale)
        case .draftCreated(let number):
            UiText.text("ipad.e15.draft_created", ["number": String(number)], locale: locale)
        case .draftRefused: UiText.text("ipad.e15.draft_refused", locale: locale)
        case .forbidden: UiText.text("ipad.e15.follow_up_forbidden", locale: locale)
        case .failed: UiText.text("ipad.e15.follow_up_failed", locale: locale)
        }
    }
}

@MainActor
@Observable
final class IPadE15FollowUpStore {
    private(set) var isBusy = false
    private(set) var notice: IPadE15FollowUpNotice?

    @ObservationIgnored private let service: any IPadE15FollowUpService

    init(service: any IPadE15FollowUpService) {
        self.service = service
    }

    /// `jpeg` is `nil` when the picked photo could not be read.
    func addPhoto(_ jpeg: Data?, batchID: String) async {
        await act(conflict: .failed) {
            guard let jpeg else { throw IPadE15FollowUpError.unreadableResponse }
            try await service.addPhoto(jpeg, batchID: batchID)
            return .photoSaved
        }
    }

    func makeDraft(recipeID: String, fromVersionID: String) async {
        await act(conflict: .draftRefused) {
            let number = try await service.createDraft(recipeID: recipeID, fromVersionID: fromVersionID)
            return .draftCreated(number: number)
        }
    }

    /// `conflict` is the notice of a `409`: only a draft has a text of its own for it.
    private func act(
        conflict: IPadE15FollowUpNotice,
        _ operation: @MainActor () async throws -> IPadE15FollowUpNotice
    ) async {
        guard !isBusy else { return }
        isBusy = true
        defer { isBusy = false }
        notice = nil
        do {
            notice = try await operation()
        } catch is CancellationError {
            return
        } catch {
            notice = switch APIError.unwrap(error)?.status {
            case 403: .forbidden
            case 409: conflict
            default: .failed
            }
        }
    }
}
