@testable import Demleme
import XCTest

@MainActor
final class IPadE12WaterMashStoreTests: XCTestCase {
    func testLoaded() async {
        let service = FakeIPadE12WaterMashService(
            water: [
                IPadE12WaterProfile(
                    id: "w1",
                    name: "City water",
                    phValue: 6.8,
                    ions: [IPadE12ProfileValue(id: "ca", value: 40)],
                    salts: [IPadE12ProfileValue(id: "gypsum", value: 2)]
                )
            ],
            mash: [
                IPadE12MashProfile(
                    id: "m1",
                    name: "Pale mash",
                    targetPhValue: 5.4,
                    acids: [IPadE12ProfileValue(id: "lactic", value: 1)]
                )
            ]
        )
        let store = IPadE12WaterMashStore(service: service)
        await store.load()

        guard case let .loaded(snapshot) = store.phase else {
            return XCTFail("The store must be loaded.")
        }
        XCTAssertEqual(snapshot.waterProfiles.count, 1)
        XCTAssertEqual(snapshot.mashProfiles.count, 1)
    }

    func testEmpty() async {
        let store = IPadE12WaterMashStore(service: FakeIPadE12WaterMashService())
        await store.load()
        XCTAssertEqual(store.phase, .empty)
    }

    func testError() async {
        let service = FakeIPadE12WaterMashService(failure: .unreadableResponse)
        let store = IPadE12WaterMashStore(service: service)
        await store.load()

        guard case .failed = store.phase else {
            return XCTFail("The store must fail.")
        }
    }
}

private struct FakeIPadE12WaterMashService: IPadE12WaterMashService {
    var water: [IPadE12WaterProfile] = []
    var mash: [IPadE12MashProfile] = []
    var failure: IPadE12WaterMashServiceError?

    func waterProfiles() async throws -> [IPadE12WaterProfile] {
        if let failure { throw failure }
        return water
    }

    func mashProfiles() async throws -> [IPadE12MashProfile] {
        if let failure { throw failure }
        return mash
    }

    func waterProfile(id: String) async throws -> IPadE12WaterProfile {
        throw IPadE12WaterMashServiceError.notAvailable
    }

    func updateWaterProfile(
        id: String,
        ions: [IPadE12ProfileValue],
        salts: [IPadE12ProfileValue]
    ) async throws -> IPadE12WaterProfile {
        throw IPadE12WaterMashServiceError.notAvailable
    }

    func mashProfile(id: String) async throws -> IPadE12MashProfile {
        throw IPadE12WaterMashServiceError.notAvailable
    }

    func calculate(_ request: IPadE12WaterCalcRequest) async throws -> IPadE12WaterCalcResult {
        throw IPadE12WaterMashServiceError.notAvailable
    }

    func profileMatch(_ request: IPadE12ProfileMatchRequest) async throws -> IPadE12ProfileMatchResult {
        throw IPadE12WaterMashServiceError.notAvailable
    }
}
