@testable import Demleme
import XCTest

@MainActor
final class IPadE39VesselMoveStoreTests: XCTestCase {
    func testLoadShowsServerOccupancies() async {
        let snapshot = IPadE39VesselMoveSnapshot(
            vessels: [
                IPadE39VesselOccupancy(
                    id: "v1",
                    name: "Vessel one",
                    occupied: "10",
                    capacity: "20",
                    fillPercent: "50",
                    status: "ready"
                )
            ]
        )
        let service = StubService(loadResult: .success(snapshot), transferResult: .success(snapshot))
        let store = IPadE39VesselMoveStore(service: service)

        await store.load()

        XCTAssertEqual(store.phase, .ready(snapshot))
        XCTAssertEqual(store.vessels, snapshot.vessels)
    }

    func testTransferSendsRequestAndShowsServerResponse() async {
        let before = IPadE39VesselMoveSnapshot(
            vessels: [
                IPadE39VesselOccupancy(
                    id: "v1",
                    name: "Vessel one",
                    occupied: "10",
                    capacity: "20",
                    fillPercent: "50",
                    status: nil
                ),
                IPadE39VesselOccupancy(
                    id: "v2",
                    name: "Vessel two",
                    occupied: "0",
                    capacity: "20",
                    fillPercent: "0",
                    status: nil
                )
            ]
        )
        let after = IPadE39VesselMoveSnapshot(
            vessels: [
                IPadE39VesselOccupancy(
                    id: "v1",
                    name: "Vessel one",
                    occupied: "5",
                    capacity: "20",
                    fillPercent: "25",
                    status: nil
                ),
                IPadE39VesselOccupancy(
                    id: "v2",
                    name: "Vessel two",
                    occupied: "5",
                    capacity: "20",
                    fillPercent: "25",
                    status: nil
                )
            ]
        )
        let service = StubService(loadResult: .success(before), transferResult: .success(after))
        let store = IPadE39VesselMoveStore(service: service)

        await store.load()
        await store.transfer(from: "v1", to: "v2", amountL: 5)

        XCTAssertEqual(
            service.transferRequests,
            [IPadE39VesselMoveRequest(fromVesselID: "v1", toVesselID: "v2", amountL: 5)]
        )
        XCTAssertEqual(store.phase, .success(after))
        XCTAssertEqual(store.vessels, after.vessels)
    }

    func testTransferRejectsSameVessel() async {
        let snapshot = IPadE39VesselMoveSnapshot(
            vessels: [
                IPadE39VesselOccupancy(
                    id: "v1",
                    name: "Vessel one",
                    occupied: "10",
                    capacity: "20",
                    fillPercent: "50",
                    status: nil
                )
            ]
        )
        let service = StubService(loadResult: .success(snapshot), transferResult: .success(snapshot))
        let store = IPadE39VesselMoveStore(service: service)

        await store.load()
        await store.transfer(from: "v1", to: "v1", amountL: 5)

        XCTAssertTrue(service.transferRequests.isEmpty)
        XCTAssertEqual(store.phase, .ready(snapshot))
    }
}

private final class StubService: IPadE39VesselMoveService, @unchecked Sendable {
    private let loadResult: Result<IPadE39VesselMoveSnapshot, Error>
    private let transferResult: Result<IPadE39VesselMoveSnapshot, Error>
    private(set) var transferRequests: [IPadE39VesselMoveRequest] = []

    init(
        loadResult: Result<IPadE39VesselMoveSnapshot, Error>,
        transferResult: Result<IPadE39VesselMoveSnapshot, Error>
    ) {
        self.loadResult = loadResult
        self.transferResult = transferResult
    }

    func load() async throws -> IPadE39VesselMoveSnapshot {
        try loadResult.get()
    }

    func transfer(_ request: IPadE39VesselMoveRequest) async throws -> IPadE39VesselMoveSnapshot {
        transferRequests.append(request)
        return try transferResult.get()
    }
}
