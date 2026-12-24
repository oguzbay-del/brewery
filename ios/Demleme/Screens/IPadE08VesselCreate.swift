import Observation
import SwiftUI

/// The values of a new vessel (`VesselCreate`). The server checks every value.
struct VesselDraft: Equatable, Sendable {
    let code: String
    let name: String?
    let kind: String
    let capacityL: Double

    /// The vessel kinds of the contract.
    static let kinds = ["fermenter", "brite", "kettle", "mash_tun", "hlt", "yeast_brink", "keg_store", "other"]
}

/// E08 writes a new vessel with `vessels_create`. It needs `settings.equipment`.
protocol VesselCreateService: Sendable {
    func canCreate() async -> Bool
    /// A refused or unanswered write throws `TankWriteFailure`.
    func create(_ draft: VesselDraft) async throws
}

struct LiveVesselCreateService: VesselCreateService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var retryKeys = RetryKeys.shared

    func canCreate() async -> Bool {
        let context = try? await workspace.context()
        return context?.permissions.contains("settings.equipment") ?? false
    }

    func create(_ draft: VesselDraft) async throws {
        guard let workspaceID = try await workspace.workspaceID(),
              let kind = Components.Schemas.VesselCreate.kindPayload(rawValue: draft.kind)
        else { throw ProductScreenServiceError.noWorkspace }
        let body = Components.Schemas.VesselCreate(
            capacity_l: draft.capacityL,
            code: draft.code,
            kind: kind,
            name: draft.name
        )
        let signature = try RetryKeys.Signature(operation: "vessels_create", workspaceID: workspaceID, body: body)
        let api = api
        let response = APIResponseCapture()
        do {
            try await APIClient.capturing(response) {
                try await retryKeys.send(signature) { idempotencyKey in
                    let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                        try await api.client.vessels_create(
                            .init(
                                path: .init(workspace_id: workspaceID),
                                headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                                body: .json(body)
                            )
                        )
                    }
                    guard case .created = output else { throw APIError.unexpected(status: 0) }
                }
            }
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            throw TankWriteFailure.from(error, body: response.errorBody)
        }
    }
}

/// Why a new vessel was not saved.
enum VesselCreateNotice: Equatable, Sendable {
    case codeTaken
    case forbidden
    /// No final answer: the same values use the same key, so a repeat adds no second vessel.
    case uncertain
    case failed

    init(_ failure: TankWriteFailure) {
        if failure.status == 403 {
            self = .forbidden
        } else if failure.codes.contains("taken") {
            self = .codeTaken
        } else {
            self = failure.isFinal ? .failed : .uncertain
        }
    }

    var key: String {
        switch self {
        case .codeTaken: "e08.tank_code_taken"
        case .forbidden: "e08.tank_forbidden"
        case .uncertain: "e08.tank_uncertain"
        case .failed: "e08.tank_failed"
        }
    }
}

@MainActor
@Observable
final class VesselCreateStore {
    var code = ""
    var name = ""
    var kind: String = VesselDraft.kinds[0]
    var capacityText = ""
    private(set) var isSaving = false
    private(set) var notice: VesselCreateNotice?

    @ObservationIgnored private let service: any VesselCreateService

    init(service: any VesselCreateService) {
        self.service = service
    }

    /// `nil` while a required value is missing or out of the contract limits.
    var draft: VesselDraft? {
        let code = code.trimmingCharacters(in: .whitespacesAndNewlines)
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (1 ... 50).contains(code.unicodeScalars.count), name.unicodeScalars.count <= 200,
              let capacityL = DailyInput.positiveNumber(capacityText)
        else { return nil }
        return VesselDraft(code: code, name: name.isEmpty ? nil : name, kind: kind, capacityL: capacityL)
    }

    var hasInvalidCapacity: Bool {
        !capacityText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && DailyInput.positiveNumber(capacityText) == nil
    }

    /// Returns `true` when the server accepted the vessel.
    func save() async -> Bool {
        guard !isSaving, let draft else { return false }
        isSaving = true
        notice = nil
        defer { isSaving = false }
        do {
            try await service.create(draft)
            return true
        } catch let failure as TankWriteFailure {
            notice = VesselCreateNotice(failure)
        } catch is CancellationError {
            return false
        } catch {
            notice = .failed
        }
        return false
    }
}

/// The small form for a new vessel, a sheet of the tank list.
struct IPadE08VesselCreateSheet: View {
    let onSaved: () -> Void

    @State private var store: VesselCreateStore
    @Environment(\.dismiss) private var dismiss

    init(service: any VesselCreateService, onSaved: @escaping () -> Void) {
        _store = State(initialValue: VesselCreateStore(service: service))
        self.onSaved = onSaved
    }

    var body: some View {
        NavigationStack {
            Form {
                if let notice = store.notice {
                    Callout(tone: .error, title: UiText.text(notice.key))
                        .accessibilityIdentifier("e08.tank.notice")
                }
                fields
            }
            .navigationTitle(UiText.text("e08.tank_add"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("common.cancel")) { dismiss() }
                        .accessibilityIdentifier("e08.tank.cancel")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(UiText.text("e08.tank_save")) { save() }
                        .disabled(store.draft == nil || store.isSaving)
                        .accessibilityIdentifier("e08.tank.save")
                }
            }
        }
        .newRetryDraft("vessels_create")
    }

    @ViewBuilder
    private var fields: some View {
        @Bindable var store = store
        TextField(UiText.text("e08.tank_code"), text: $store.code)
            .textInputAutocapitalization(.characters)
            .autocorrectionDisabled()
            .accessibilityLabel(Text(UiText.text("e08.tank_code")))
            .accessibilityIdentifier("e08.tank.code")
        TextField(UiText.text("e08.tank_name"), text: $store.name)
            .accessibilityLabel(Text(UiText.text("e08.tank_name")))
            .accessibilityIdentifier("e08.tank.name")
        Picker(UiText.text("e08.tank_kind"), selection: $store.kind) {
            ForEach(VesselDraft.kinds, id: \.self) { kind in
                Text(TankDisplay.field(kind)).tag(kind)
            }
        }
        .accessibilityIdentifier("e08.tank.kind")
        TextField(UiText.text("e08.tank_capacity"), text: $store.capacityText)
            .keyboardType(.decimalPad)
            .accessibilityLabel(Text(UiText.text("e08.tank_capacity")))
            .accessibilityIdentifier("e08.tank.capacity")
        if store.hasInvalidCapacity {
            Text(UiText.text("e08.tank_capacity_invalid"))
                .font(.footnote)
                .foregroundStyle(.red)
        }
    }

    private func save() {
        Task {
            guard await store.save() else { return }
            onSaved()
            dismiss()
        }
    }
}
