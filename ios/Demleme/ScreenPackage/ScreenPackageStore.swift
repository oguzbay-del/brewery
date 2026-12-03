import Foundation
import Observation

@MainActor
@Observable
final class ScreenPackageStore {
    private(set) var phase: ScreenPackagePhase = .idle

    let key: ScreenPackageKey
    @ObservationIgnored private let service: any ScreenPackageService
    @ObservationIgnored private let request: ScreenPackageRequest

    init(
        key: ScreenPackageKey,
        service: any ScreenPackageService,
        request: ScreenPackageRequest = .init()
    ) {
        self.key = key
        self.service = service
        self.request = request
    }

    func load(permission: ScreenPackagePermission = .allowed) async {
        phase = .loading
        do {
            let snapshot = try await service.load(key: key, request: request)
            phase = ScreenPackageState.loaded(
                snapshot,
                permission: permission,
                empty: ScreenPackageMessage(title: "No data", detail: "No records are available."),
                permissionDenied: ScreenPackageMessage(
                    title: "Access denied",
                    detail: "You cannot view this screen."
                )
            )
        } catch {
            phase = ScreenPackageState.failed(
                error,
                errorMessage: ScreenPackageMessage(
                    title: "Load failed",
                    detail: "The content could not be loaded."
                ),
                permissionMessage: ScreenPackageMessage(
                    title: "Access denied",
                    detail: "You cannot view this screen."
                )
            )
        }
    }

    func perform(
        action: String,
        values: [String: String],
        permission: ScreenPackagePermission = .allowed
    ) async -> Bool {
        guard permission.canWrite else { return false }
        do {
            try await service.perform(key: key, action: action, values: values, request: request)
            await load(permission: permission)
            return true
        } catch {
            phase = ScreenPackageState.failed(
                error,
                errorMessage: ScreenPackageMessage(
                    title: "Action failed",
                    detail: "The action could not be completed."
                ),
                permissionMessage: ScreenPackageMessage(
                    title: "Access denied",
                    detail: "You cannot complete this action."
                )
            )
            return false
        }
    }
}
