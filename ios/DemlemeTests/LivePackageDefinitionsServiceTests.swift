@testable import Demleme
import Foundation
import Testing

private let packageType = """
{"id":"type-1","kind":"keg","name":"Keg 30 L","volume_l":30,"single_use":false,"system":false,
 "material":"Steel"}
"""

private let createdContainers = """
{"items":[{"scan_token":"token","container":{"id":"c-1","serial_number":"KEG-1",
 "package_type_id":"type-1","package_type_name":"Keg 30 L","package_kind":"keg","volume_l":30,
 "status":"clean","ownership":"own","created_at":"2026-12-22T10:00:00Z","updated_at":"2026-12-22T10:00:00Z",
 "version":1}}]}
"""

private func container(id: String, status: String) -> String {
    """
    {"id":"\(id)","serial_number":"KEG-1","package_type_id":"type-1","package_type_name":"Keg 30 L",\
    "package_kind":"keg","volume_l":30,"status":"\(status)","ownership":"own","created_at":"2026-12-22T10:00:00Z",\
    "updated_at":"2026-12-22T10:00:00Z","version":1}
    """
}

private func containerPage(id: String, status: String, next: String) -> String {
    "{\"items\":[\(container(id: id, status: status))],\"status_counts\":[],\"next_cursor\":\(next)}"
}

struct LivePackageDefinitionsServiceTests {
    @Test func packageTypesMapsTheServerRows() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(body: "{\"items\":[\(packageType)]}"),
        ])
        let service = LivePackageDefinitionsService(api: transport.api)
        let types = try await service.packageTypes()

        #expect(types.map(\.id) == ["type-1"])
        #expect(types.first?.kind == .keg)
        #expect(types.first?.returnable == true)
        #expect(await transport.requests.last?.path == "/v1/workspaces/ws-1/package-types")
    }

    @Test func containersReadsEveryPageAndSkipsRetiredOnes() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(body: containerPage(id: "c-1", status: "out", next: "\"p2\"")),
            .init(body: containerPage(id: "c-2", status: "retired", next: "null")),
        ])
        let service = LivePackageDefinitionsService(api: transport.api)
        let records = try await service.containers()

        #expect(records.map(\.id) == ["c-1"])
        #expect(records.first?.fillState == .filled)
        let request = try #require(await transport.requests.last)
        #expect(request.path.hasPrefix("/v1/workspaces/ws-1/containers?"))
        #expect(request.path.contains("cursor=p2"))
    }

    @Test func fillContainerSendsTheLineAndTheContainer() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(body: "{\"items\":[\(container(id: "c-1", status: "filled"))]}"),
        ])
        let service = LivePackageDefinitionsService(api: transport.api)
        let draft = ContainerFillDraft(containerID: "c-1", volume: "30", packagingRunLineID: "line-1")
        let record = try await service.fillContainer(draft)

        #expect(record.fillState == .filled)
        let request = try #require(await transport.requests.last)
        #expect(request.path == "/v1/workspaces/ws-1/containers/fill")
        #expect(request.idempotencyKey?.isEmpty == false)
        let body = try request.json()
        #expect(body["packaging_run_line_id"] as? String == "line-1")
        #expect(body["container_ids"] as? [String] == ["c-1"])
    }

    @Test func createPackageTypeSendsTheDraft() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(status: 201, body: packageType),
        ])
        let service = LivePackageDefinitionsService(api: transport.api)
        let draft = PackageTypeDraft(kind: .keg, name: "Keg 30 L", volume: "30,0", material: "", returnable: true)
        _ = try await service.createPackageType(draft)

        let request = try #require(await transport.requests.last)
        #expect(request.idempotencyKey?.isEmpty == false)
        let body = try request.json()
        #expect(body["volume_l"] as? Double == 30)
        #expect(body["single_use"] as? Bool == false)
        #expect(body["material"] == nil)
    }

    @Test func createContainerSendsTheLabelAsSerialNumber() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(status: 201, body: createdContainers),
        ])
        let service = LivePackageDefinitionsService(api: transport.api)
        let record = try await service.createContainer(ContainerCreateDraft(packageTypeID: "type-1", label: "KEG-1"))

        #expect(record.label == "KEG-1")
        #expect(record.fillState == .empty)
        let request = try #require(await transport.requests.last)
        #expect(request.path == "/v1/workspaces/ws-1/containers")
        let body = try request.json()
        #expect(body["serial_numbers"] as? [String] == ["KEG-1"])
    }

    @Test(arguments: [403, 404])
    func serverErrorKeepsStatusAndRequestID(status: Int) async throws {
        let transport = QueuedTransport([QueuedTransport.session(), QueuedTransport.problem(status)])
        let service = LivePackageDefinitionsService(api: transport.api)

        await #expect(
            throws: PackageDefinitionsError.request(status: status, code: "forbidden", requestID: "req-9")
        ) {
            _ = try await service.packageTypes()
        }
    }

    @Test func fillContainerSendsNoRequest() async {
        let transport = QueuedTransport([])
        let service = LivePackageDefinitionsService(api: transport.api)

        await #expect(throws: PackageDefinitionsError.self) {
            _ = try await service.fillContainer(ContainerFillDraft(containerID: "c-1", volume: "30"))
        }
        #expect(await transport.requests.isEmpty)
    }
}
