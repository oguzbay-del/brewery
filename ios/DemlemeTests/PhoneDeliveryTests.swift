@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

@MainActor
struct PhoneDeliveryScopeTests {
    @Test("Every candidate maps to the exact panel")
    func panelIDsMatchTheMatrix() {
        #expect(PhoneDeliveryScreen.e26.panelID == "pane-rp")
        #expect(PhoneDeliveryScreen.e27.panelID == "pane-fp")
        #expect(PhoneDeliveryScreen.e29.panelID == "pane-eqw")
        #expect(PhoneDeliveryScreen.e30.panelID == "pane-dv")
        #expect(PhoneDeliveryScreen.e31.panelID == "pane-rcv")
        #expect(PhoneDeliveryScreen.e32.panelID == "pane-cal")
        #expect(PhoneDeliveryScreen.e33.panelID == "pane-mead")
        #expect(PhoneDeliveryScreen.e34.panelID == "pane-es")
        #expect(PhoneDeliveryScreen.e35.panelID == "pane-sub")
        #expect(PhoneDeliveryScreen.e36.panelID == "pane-se")
    }

    @Test("Modes follow the exact iPhone plan")
    func modesFollowThePlan() {
        let readOnly: [PhoneDeliveryScreen] = [.e26, .e27, .e32, .e33]
        let full: [PhoneDeliveryScreen] = [.e29, .e30, .e34, .e35, .e36]
        for screen in readOnly {
            #expect(screen.mode == .readOnly)
        }
        for screen in full {
            #expect(screen.mode == .full)
        }
        #expect(PhoneDeliveryScreen.e31.mode == .shortAction)
    }

    @Test("Read-only routes reject every action")
    func readOnlyRoutesRejectActions() {
        for screen in PhoneDeliveryScreen.allCases where screen.mode == .readOnly {
            for operation in screen.writeOperations {
                #expect(!PhoneDeliveryActionPolicy.permits(operation: operation, for: screen))
            }
        }
    }

    @Test("E27 read-only list has no write operations")
    func e27ReadOnlyListHasNoWriteOperations() {
        #expect(PhoneDeliveryScreen.e27.mode == .readOnly)
        #expect(PhoneDeliveryScreen.e27.writeOperations.isEmpty)
    }

    @Test("E33 read-only recipe list has no write operations")
    func e33ReadOnlyRecipeListHasNoWriteOperations() {
        #expect(PhoneDeliveryScreen.e33.mode == .readOnly)
        #expect(PhoneDeliveryScreen.e33.writeOperations.isEmpty)
        #expect(PhoneDeliveryScreen.e33.readOperations.contains("recipe_list"))
    }

    @Test("Recipe kind filter defaults to all kinds")
    func recipeKindFilterDefaultsToAllKinds() {
        #expect(PhoneDeliveryRequest().kind == nil)
        #expect(PhoneDeliveryRequest(kind: "mead").kind == "mead")
    }

    @Test("Routes expose documented operation IDs")
    func operationIDsMatchDocumentedContracts() {
        #expect(PhoneDeliveryScreen.e27.readOperations == ["fermentation_profiles_list"])
        #expect(PhoneDeliveryScreen.e29.writeOperations == ["equipment_wizard"])
        #expect(PhoneDeliveryScreen.e30.readOperations == ["device_list"])
        #expect(PhoneDeliveryScreen.e30.writeOperations == ["device_create"])
        #expect(PhoneDeliveryScreen.e31.writeOperations == ["stock_receive"])
        #expect(PhoneDeliveryScreen.e32.readOperations == ["calendar_list"])
        #expect(PhoneDeliveryScreen.e35.readOperations == ["subscription_get"])
        #expect(PhoneDeliveryScreen.e36.readOperations == ["search"])
        #expect(PhoneDeliveryScreen.e26.readOperations.isEmpty)
        #expect(PhoneDeliveryScreen.e34.readOperations.isEmpty)
    }

    @Test("E31 short action writes only stock receive")
    func e31WritesOnlyStockReceive() {
        // The exact set, not a subset: the short action has one write operation.
        #expect(PhoneDeliveryScreen.e31.writeOperations == ["stock_receive"])
        #expect(PhoneDeliveryScreen.e31.readOperations.contains("stock_lot_list"))
        #expect(PhoneDeliveryScreen.e31.mode == .shortAction)
        #expect(PhoneDeliveryActionPolicy.permits(operation: "stock_receive", for: .e31))
    }

    @Test("E31 exposes no stock move, adjust or delete action")
    func e31HasNoStockEditingActions() {
        let forbidden = [
            "stock_adjust",
            "stock_move",
            "stock_delete",
            "stock_lot_adjust",
            "stock_lot_move",
            "stock_lot_delete",
            "stock_count_adjust",
        ]
        let writes = Set(PhoneDeliveryScreen.e31.writeOperations)
        for operation in forbidden {
            #expect(!writes.contains(operation))
        }
        // A count on the phone is a receive, not a correction of the server value.
        #expect(writes.count == 1)
    }

    @Test("E30 device pairing writes only through device_create")
    func devicePairingWritesOnlyThroughDeviceCreate() {
        #expect(PhoneDeliveryScreen.e30.writeOperations == ["device_create"])
        #expect(PhoneDeliveryScreen.e30.readOperations == ["device_list"])
    }

    @Test("The four-question wizard advances and returns")
    func wizardMovesWithinFourSteps() {
        var state = PhoneEquipmentWizardState()
        state.moveNext(fieldCount: 4)
        state.moveNext(fieldCount: 4)
        state.moveNext(fieldCount: 4)
        state.moveNext(fieldCount: 4)
        #expect(state.step == 3)
        state.moveBack()
        #expect(state.step == 2)
    }
}

@MainActor
struct PhoneSearchRouteTests {
    @Test("E36 is a full-mode screen with only the search operation")
    func e36UsesOnlySearch() {
        #expect(PhoneDeliveryScreen.e36.mode == .full)
        #expect(PhoneDeliveryScreen.e36.readOperations == ["search"])
        #expect(PhoneDeliveryScreen.e36.writeOperations.isEmpty)
    }

    @Test("Only a search screen sends the typed query")
    func onlySearchScreensSendTheTypedQuery() {
        #expect(PhoneDeliveryView.supportsSearch(.e36))
        #expect(!PhoneDeliveryView.supportsSearch(.e27))
        #expect(PhoneDeliveryView.searchQuery(for: .e36, typed: "cider") == "cider")
        #expect(PhoneDeliveryView.searchQuery(for: .e27, typed: "cider") == "")
    }

    @Test("The sent search query has no leading or trailing space")
    func searchQueryIsTrimmed() {
        #expect(PhoneDeliveryView.searchQuery(for: .e36, typed: "  cider \n") == "cider")
        #expect(PhoneDeliveryView.searchQuery(for: .e36, typed: "   ") == "")
    }
}

private actor PhoneDeliveryTransport: ClientTransport {
    private(set) var paths: [String] = []
    private let sessionJSON = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"home","name":"W",\
    "region":"us","status":"active","permissions":[],"shares":[]}]}
    """
    private let profileJSON = """
    {"items":[{"id":"0192f1c0-7a3b-7000-8000-000000000101","name":"Ale",\
    "notes":"Read only","steps":[{"temp_c":20,"duration_min":120}],\
    "created_at":"2026-11-13T10:00:00Z","updated_at":"2026-11-13T10:00:00Z","version":1}],\
    "next_cursor":null}
    """
    private let searchJSON = """
    {"items":[{"id":"0192f1c0-7a3b-7000-8000-000000000102","type":"recipe",\
    "title":"Cider","subtitle":"Home","rank":1}]}
    """

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let path = request.path ?? ""
        paths.append(path)
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(sessionJSON))
        }
        if path.hasSuffix("/fermentation-profiles") {
            return (response, HTTPBody(profileJSON))
        }
        if path.contains("/search") {
            return (response, HTTPBody(searchJSON))
        }
        response.status = .notFound
        return (response, HTTPBody(#"{"code":"not_found"}"#))
    }
}

struct LivePhoneDeliveryServiceTests {
    @Test("Fermentation profile reads use the documented route")
    func loadsProfilesFromDocumentedAPI() async throws {
        let transport = PhoneDeliveryTransport()
        let service = makeService(transport)
        let snapshot = try await service.load(
            route: PhoneDeliveryRoute(screen: .e27),
            request: PhoneDeliveryRequest()
        )

        #expect(snapshot.rows.first?.title == "Ale")
        #expect(snapshot.rows.first?.value == "1")
        #expect(await transport.paths.last?
            .hasSuffix("/v1/workspaces/0192f1c0-7a3b-7000-8000-00000000000c/fermentation-profiles")
            == true)
    }

    @Test("Search reads use the documented route and query")
    func loadsSearchFromDocumentedAPI() async throws {
        let transport = PhoneDeliveryTransport()
        let service = makeService(transport)
        let snapshot = try await service.load(
            route: PhoneDeliveryRoute(screen: .e36),
            request: PhoneDeliveryRequest(query: "cider")
        )

        #expect(snapshot.rows.first?.title == "Cider")
        #expect(snapshot.rows.first?.value == "recipe")
        #expect(await transport.paths.last?.contains("?q=cider") == true)
    }

    @Test("E26 has no invented API contract")
    func rejectsMissingReportContract() async {
        let transport = PhoneDeliveryTransport()
        let service = makeService(transport)
        await #expect(throws: PhoneDeliveryServiceError.noReportContract) {
            _ = try await service.load(
                route: PhoneDeliveryRoute(screen: .e26),
                request: PhoneDeliveryRequest()
            )
        }
    }

    private func makeService(_ transport: PhoneDeliveryTransport) -> LivePhoneDeliveryService {
        let api = APIClient(
            serverURL: URL(string: "https://api.example.test")!,
            transport: transport
        )
        return LivePhoneDeliveryService(
            api: api,
            workspace: WorkspaceResolver(api: api)
        )
    }
}
