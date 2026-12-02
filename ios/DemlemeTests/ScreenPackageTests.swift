@testable import Demleme
import Foundation
import Testing

struct ScreenPackageTests {
    @Test func registryCoversIssueKeysAndPanels() {
        #expect(ScreenPackageKey.allCases.map(\.rawValue) == [
            "E31", "E32", "E33", "E34", "E35", "E36", "E38", "E39", "E40", "E41",
        ])
        #expect(ScreenPackageKey.allCases.map(\.panelID) == [
            "pane-rcv", "pane-cal", "pane-mead", "pane-es", "pane-sub",
            "pane-se", "pane-sg", "pane-mv", "pane-us", "pane-us",
        ])
        #expect(ScreenPackageKey.e34.hasOwnedImplementation == false)
    }

    @Test func packageUsesServerAPIsWithoutClientCalculationOperations() {
        #expect(ScreenPackageKey.e31.apiOperations.contains("stock_receive"))
        #expect(ScreenPackageKey.e32.apiOperations.contains("calendar_plan"))
        #expect(ScreenPackageKey.e33.apiOperations.contains("recipe_version_get"))
        #expect(ScreenPackageKey.e35.apiOperations.contains("subscription_get"))
        #expect(ScreenPackageKey.e36.apiOperations.contains("search"))
        #expect(ScreenPackageKey.e38.apiOperations.contains("style_mapping_list"))
        #expect(ScreenPackageKey.e39.apiOperations == ["vessels_list", "vessels_get"])
        #expect(ScreenPackageKey.e40.apiOperations.contains("shareddevices_switch"))
        #expect(ScreenPackageKey.e41.apiOperations.contains("invitations_create"))
        #expect(ScreenPackageKey.e34.apiOperations.isEmpty)
        #expect(ScreenPackageKey.e39.canSubmit == false)
        #expect(ScreenPackageKey.e38.canSubmit == false)
        #expect(ScreenPackageKey.e41.canSubmit)
    }

    @Test func localizedCopyExistsForTRAndEN() {
        for key in ScreenPackageKey.allCases {
            let tr = ScreenPackageCopy.text(for: key, locale: .tr)
            let en = ScreenPackageCopy.text(for: key, locale: .en)
            #expect(!tr.title.isEmpty)
            #expect(!en.title.isEmpty)
            #expect(tr.title != en.title)
        }
    }

    @Test func sharedViewsKeepPhoneOnlyKeysConsumable() {
        #expect(ScreenPackageKey.e31.isIPhoneConsumable)
        #expect(ScreenPackageKey.e32.isIPhoneConsumable)
        #expect(ScreenPackageKey.e33.isIPhoneConsumable)
        #expect(ScreenPackageKey.e36.isIPhoneConsumable)
        #expect(ScreenPackageKey.e38.isIPhoneConsumable)
        #expect(!ScreenPackageKey.e39.isIPhoneConsumable)
        #expect(!ScreenPackageKey.e40.isIPhoneConsumable)
        #expect(!ScreenPackageKey.e41.isIPhoneConsumable)
    }

    @Test func permissionBlocksWrites() {
        #expect(ScreenPackagePermission.allowed.canWrite)
        #expect(!ScreenPackagePermission.readOnly(reason: "read only").canWrite)
        #expect(!ScreenPackagePermission.denied(reason: "denied").canWrite)
    }

    @Test func stateMapsLoadingEmptyErrorAndPermission() {
        let empty = ScreenPackageMessage(title: "No data", detail: "Add one item.")
        let snapshot = ScreenPackageSnapshot(
            metrics: [],
            sections: [],
            inspectorFields: [],
            actions: [],
            notice: nil
        )
        #expect(ScreenPackagePhase.loading == .loading)
        #expect(
            ScreenPackageState.loaded(
                snapshot,
                permission: .allowed,
                empty: empty,
                permissionDenied: .init(title: "Access denied", detail: "Permission is required.")
            ) == .empty(empty)
        )
        #expect(
            ScreenPackageState.loaded(
                snapshot,
                permission: .denied(reason: "Forbidden"),
                empty: empty,
                permissionDenied: .init(title: "Access denied", detail: "Permission is required.")
            ) == .permission(
                ScreenPackageProblem(title: "Access denied", detail: "Forbidden", requestID: nil)
            )
        )
        expectFailureStates()
    }

    private func expectFailureStates() {
        #expect(
            ScreenPackageState.failed(
                APIError.problem(
                    code: "forbidden",
                    status: 403,
                    requestId: "req-403",
                    title: nil
                ),
                errorMessage: .init(title: "Load failed", detail: "Try again."),
                permissionMessage: .init(title: "Access denied", detail: "Permission is required.")
            ) == .permission(
                ScreenPackageProblem(
                    title: "Access denied",
                    detail: "Permission is required.",
                    requestID: "req-403"
                )
            )
        )
        #expect(
            ScreenPackageState.failed(
                APIError.problem(
                    code: "unavailable",
                    status: 503,
                    requestId: "req-503",
                    title: nil
                ),
                errorMessage: .init(title: "Load failed", detail: "Try again."),
                permissionMessage: .init(title: "Access denied", detail: "Permission is required.")
            ) == .error(
                ScreenPackageProblem(
                    title: "Load failed",
                    detail: "Try again.",
                    requestID: "req-503"
                )
            )
        )
    }

    @Test func iPadAcceptanceMatrixUsesSplitLayout() {
        for viewport in ScreenPackageViewport.acceptanceMatrix.filter(\.isPad) {
            #expect(
                ScreenPackageLayout.usesSplit(
                    availableWidth: viewport.width,
                    isPad: true
                ),
                "Expected split layout for \(viewport.name)"
            )
            #expect(
                !ScreenPackageLayout.usesInspectorSheet(
                    availableWidth: viewport.width,
                    isPad: true
                ),
                "Expected visible inspector for \(viewport.name)"
            )
        }
    }

    @Test func iPhoneRegressionKeepsCompactLayoutAtDynamicType() {
        for viewport in ScreenPackageViewport.acceptanceMatrix.filter({ !$0.isPad }) {
            #expect(viewport.usesCompactLayout)
            #expect(
                !ScreenPackageLayout.usesSplit(
                    availableWidth: viewport.width,
                    isPad: false
                ),
                "Expected compact layout for \(viewport.name)"
            )
        }
    }

    @Test func acceptanceMatrixCoversThemesLocalesAndAccessibility() {
        let matrix = ScreenPackageAcceptanceCase.matrix
        #expect(matrix.count == 48)
        #expect(Set(matrix.map(\.theme)).count == 4)
        #expect(Set(matrix.map(\.locale.rawValue)).count == 2)
        #expect(matrix.allSatisfy { $0.usesAccessibilityText })
        #expect(matrix.filter { $0.viewport.isPad }.count == 32)
        #expect(matrix.filter { !$0.viewport.isPad }.count == 16)
    }

    @Test func controlsMeetMinimumTouchTarget() {
        #expect(ScreenPackageLayout.controlHeight() >= 44)
        #expect(ScreenPackageLayout.controlHeight() == Double(DemlemeMetric.tapMin))
    }
}

extension ScreenPackageTests {
    @MainActor
    @Test func liveStoreLoadsThroughAPIServiceBoundary() async {
        let snapshot = ScreenPackageSnapshot(
            metrics: [],
            sections: [
                .init(
                    id: "items",
                    title: "Items",
                    rows: [.init(id: "1", title: "One", detail: nil, value: nil, tone: .neutral)]
                ),
            ],
            inspectorFields: [],
            actions: [],
            notice: nil
        )
        let store = ScreenPackageStore(
            key: .e31,
            service: FixtureScreenPackageService(snapshots: [.e31: snapshot])
        )

        await store.load()

        #expect(store.phase == .ready(snapshot))
    }

    @MainActor
    @Test func storePreservesEmptyPermissionAndAPIRequestErrors() async {
        let emptyStore = ScreenPackageStore(
            key: .e36,
            service: FixtureScreenPackageService(snapshots: [:])
        )
        await emptyStore.load()
        #expect(emptyStore.phase == .empty(ScreenPackageMessage(title: "No data", detail: "No records are available.")))

        let deniedStore = ScreenPackageStore(
            key: .e41,
            service: FixtureScreenPackageService(
                snapshots: [:],
                failure: APIError.problem(
                    code: "forbidden",
                    status: 403,
                    requestId: "req-package",
                    title: nil
                )
            )
        )
        await deniedStore.load()
        #expect(
            deniedStore.phase == .permission(
                ScreenPackageProblem(
                    title: "Access denied",
                    detail: "You cannot view this screen.",
                    requestID: "req-package"
                )
            )
        )

    }

    @MainActor
    @Test func storeKeepsReadOnlySnapshotVisible() async {
        let store = ScreenPackageStore(
            key: .e31,
            service: FixtureScreenPackageService(snapshots: [.e31: .preview])
        )
        await store.load(permission: .readOnly(reason: "Read-only workspace"))
        #expect(store.phase == .ready(.preview))
    }

    @MainActor
    @Test func storeSendsWriteActionAndReloads() async {
        let snapshot = ScreenPackageSnapshot(
            metrics: [],
            sections: [
                .init(
                    id: "lots",
                    title: "Lots",
                    rows: [.init(id: "1", title: "Malt", detail: nil, value: "4 kg", tone: .ok)]
                ),
            ],
            inspectorFields: [],
            actions: [],
            notice: nil
        )
        let store = ScreenPackageStore(
            key: .e31,
            service: FixtureScreenPackageService(snapshots: [.e31: snapshot])
        )

        let succeeded = await store.perform(
            action: "receive-stock",
            values: ["ingredient_id": UUID().uuidString, "quantity": "4"]
        )

        #expect(succeeded)
        #expect(store.phase == .ready(snapshot))
        let blocked = await store.perform(
            action: "receive-stock",
            values: [:],
            permission: .readOnly(reason: "Read-only")
        )
        #expect(!blocked)
    }
}
