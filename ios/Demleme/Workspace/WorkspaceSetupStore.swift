import Foundation
import Observation

/// State of the workspace setup form. It holds no business rule: the server validates the values.
@MainActor
@Observable
final class WorkspaceSetupStore {
    enum Phase: Equatable {
        case editing
        case saving
        case created(WorkspaceContext)
        /// The server rejected the values (`422`).
        case invalid
        case failed(code: String?)
    }

    /// The longest name the server accepts.
    static let maxNameLength = 200

    var name = ""
    var mode = WorkspaceCreateInput.Mode.home
    var region: WorkspaceCreateInput.Region
    var country: String
    var timeZone: String
    private(set) var phase = Phase.editing

    @ObservationIgnored private let service: any WorkspaceSetupService

    /// The defaults come from the device: its region code and its time zone. The user can change them.
    init(
        service: any WorkspaceSetupService,
        deviceRegion: String? = Locale.current.region?.identifier,
        deviceTimeZone: String = TimeZone.current.identifier
    ) {
        self.service = service
        let code = (deviceRegion ?? "US").uppercased()
        country = code.count == 2 ? code : "US"
        region = code == "GB" ? .uk : .us
        timeZone = deviceTimeZone
    }

    var trimmedName: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }

    /// True when the form has a value in each field. The server still checks the values.
    var canSubmit: Bool {
        guard phase != .saving else { return false }
        return !trimmedName.isEmpty
            && trimmedName.count <= Self.maxNameLength
            && country.count == 2
            && !timeZone.isEmpty
    }

    var input: WorkspaceCreateInput {
        WorkspaceCreateInput(
            name: trimmedName,
            mode: mode,
            region: region,
            country: country.uppercased(),
            timeZone: timeZone
        )
    }

    /// Sends the form. On success the phase holds the new workspace context.
    func submit() async {
        guard canSubmit else { return }
        phase = .saving
        do {
            phase = .created(try await service.create(input))
        } catch {
            let apiError = APIError.unwrap(error)
            if apiError?.status == 422 {
                phase = .invalid
            } else {
                phase = .failed(code: apiError?.code)
            }
        }
    }

    /// Back to the form after an error.
    func edit() {
        if case .created = phase { return }
        phase = .editing
    }
}
