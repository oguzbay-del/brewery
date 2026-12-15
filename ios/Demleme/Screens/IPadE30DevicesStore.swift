import Foundation
import Observation

extension DeliveryScreenState: Equatable where Value: Equatable {
    static func == (lhs: Self, rhs: Self) -> Bool {
        switch (lhs, rhs) {
        case (.loading, .loading), (.empty, .empty):
            true
        case let (.failed(left), .failed(right)):
            left == right
        case let (.ready(left), .ready(right)):
            left == right
        default:
            false
        }
    }
}

enum DeviceScreenPhase: Equatable, Sendable {
    case content(DeliveryScreenState<[DeviceSummary]>)
    case permission
}

extension DeviceScreenPhase {
    var isPermission: Bool {
        if case .permission = self { return true }
        return false
    }

    var isEmptyState: Bool {
        if case .content(.empty) = self { return true }
        return false
    }

    var isFailed: Bool {
        if case .content(.failed) = self { return true }
        return false
    }

    var failedRequestID: String? {
        if case .content(.failed(let requestID)) = self { return requestID }
        return nil
    }

    var readyDevices: [DeviceSummary]? {
        if case .content(.ready(let devices)) = self { return devices }
        return nil
    }
}

@MainActor
@Observable
final class IPadE30DevicesStore {
    private(set) var phase: DeviceScreenPhase = .content(.loading)

    func load(using service: DeviceListService) async {
        phase = .content(.loading)
        do {
            let devices = try await service.list()
            phase = .content(devices.isEmpty ? .empty : .ready(devices))
        } catch {
            phase = Self.resolvePhase(for: error)
        }
    }

    func add(
        _ request: DevicePairingRequest,
        create: DeviceCreateService,
        list: DeviceListService
    ) async {
        do {
            _ = try await create.create(request)
            await load(using: list)
        } catch {
            phase = Self.resolvePhase(for: error)
        }
    }

    func remove(
        deviceID: String,
        delete: DeviceDeleteService,
        list: DeviceListService
    ) async {
        do {
            try await delete.delete(deviceID: deviceID)
            await load(using: list)
        } catch {
            phase = Self.resolvePhase(for: error)
        }
    }

    static func resolvePhase(for error: any Error) -> DeviceScreenPhase {
        guard let apiError = APIError.unwrap(error) else {
            return .content(.failed(requestID: nil))
        }
        return phase(forStatus: apiError.status, requestID: apiError.requestId)
    }

    static func phase(forStatus status: Int, requestID: String?) -> DeviceScreenPhase {
        switch status {
        case 401, 403:
            return .permission
        default:
            return .content(.failed(requestID: requestID))
        }
    }
}
