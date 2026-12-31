import SwiftUI
import UIKit

/// E11 (`pane-rl`) in the Recipes and Batches tabs.
///
/// `RecipeBatchListStore` needs the workspace id. This view finds the workspace first,
/// then shows `RecipeBatchListView` with the live `recipe_list`, `batch_list`,
/// `folder_list` and `tag_list` operations.
struct RecipeBatchRoute: View {
    let live: AppLive?
    let kind: RecipeBatchListKind

    @State private var phase: Phase = .loading
    @State private var attempt = 0
    /// True when the recipe list offers "start from template" (E01, T3.11): always on the
    /// iPad; on the iPhone only in Home mode (plan › iPhone kapsamı: Ev'de tarif sihirbazı).
    @State private var offersTemplates = false
    @State private var showTemplates = false
    /// The compact recipe wizard (E01), on the iPhone in Home mode.
    @State private var showWizard = false
    /// The blank recipe form (E01) on the iPad.
    @State private var showBlankRecipe = false
    /// The folders and tags of the workspace (E11) on the iPad.
    @State private var showOrganization = false
    @State private var refreshCount = 0

    private enum Phase {
        case loading
        case ready(RecipeBatchListStore)
        case noWorkspace
        case failed
        case unavailable
    }

    var body: some View {
        content
            .task(id: attempt) { await resolve() }
    }

    @ViewBuilder
    private var content: some View {
        switch phase {
        case .loading:
            ProgressView(RecipeBatchRouteText.labels.loading)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("recipe_batch_route.loading")
        case .ready(let store):
            RecipeBatchListView(
                store: store,
                labels: RecipeBatchRouteText.labels,
                stages: RecipeBatchRouteText.stages,
                initialKind: kind,
                onSelect: { _ in },
                detail: batchSummary
            )
            .recipeListAction(recipeActions, refreshCount: refreshCount)
            .accessibilityIdentifier("recipe_batch_route.list")
            .sheet(isPresented: $showTemplates) { templateSheet }
            .sheet(isPresented: $showWizard) { wizardSheet }
            .sheet(isPresented: $showBlankRecipe, onDismiss: { refreshCount += 1 }, content: { blankRecipeSheet })
            .sheet(
                isPresented: $showOrganization,
                onDismiss: { Task { await store.reloadFilters() } },
                content: { organizationSheet }
            )
        case .noWorkspace:
            ContentUnavailableView(UiText.text("modules.empty"), systemImage: "tray")
                .accessibilityIdentifier("recipe_batch_route.no_workspace")
        case .failed:
            Callout(
                tone: .error,
                title: RecipeBatchRouteText.labels.error,
                action: CalloutAction(title: RecipeBatchRouteText.labels.retry) { attempt += 1 }
            )
            .padding(DemlemeMetric.space4)
            .frame(maxHeight: .infinity, alignment: .top)
            .accessibilityIdentifier("recipe_batch_route.error")
        case .unavailable:
            ContentUnavailableView(RecipeBatchRouteText.unavailable, systemImage: "icloud.slash")
                .accessibilityIdentifier("recipe_batch_route.unavailable")
        }
    }

    /// The detail of a selected row. A batch opens E15 (`pane-bs`) with the live batch summary
    /// service and the brew-day control (E04); the iPhone shows the compact summary
    /// with the calibration suggestion (E54).
    /// A recipe opens the editor (E02, T3.9) on the iPad and the read-only reader on the iPhone.
    private func batchSummary(_ row: RecipeBatchListRow) -> AnyView? {
        guard let live else { return nil }
        switch row {
        case .batch(let item):
            let service = LiveIPadE15BatchSummaryService(api: live.api, workspace: live.workspace)
            // The iPhone shows the compact summary (plan › iPhone kapsamı).
            if UIDevice.current.userInterfaceIdiom == .phone {
                return AnyView(
                    BrewDayEntry(live: live, batchID: item.id) {
                        PhoneLiveCompactDestination(
                            screen: .e15,
                            loader: LivePhoneE15Loader(service: service, batchID: item.id),
                            calibration: PhoneCalibrationSource(
                                batchID: item.id,
                                service: LiveCalibrationSuggestionService(api: live.api, workspace: live.workspace)
                            )
                        )
                    }
                    .modifier(BatchDailyLinks(live: live, batchID: item.id, isPad: false))
                )
            }
            return AnyView(padBatchSummary(live: live, batchID: item.id, service: service))
        case .recipe(let item):
            let service = LiveRecipeEditorService(api: live.api, workspace: live.workspace)
            let detail = RecipeDetailView(
                service: service,
                recipeID: item.id,
                isPad: isPad,
                live: live,
                onRecipeChanged: { refreshCount += 1 }
            )
            // The split view detail column has no stack. The editor tools push in this one.
            return isPad ? AnyView(NavigationStack { detail }) : AnyView(detail)
        }
    }

    /// The split view detail column has no stack. The quality screen (E21) pushes in this one.
    private func padBatchSummary(
        live: AppLive, batchID: String, service: LiveIPadE15BatchSummaryService
    ) -> some View {
        NavigationStack {
            BrewDayEntry(live: live, batchID: batchID) {
                IPadE15BatchSummaryView(
                    service: service,
                    batchID: batchID,
                    placement: LiveTankPlacementService(api: live.api, workspace: live.workspace),
                    followUp: IPadE15FollowUp(
                        service: LiveIPadE15FollowUpService(api: live.api, workspace: live.workspace),
                        batchStart: LiveBatchStartService(api: live.api, workspace: live.workspace)
                    )
                )
                    .toolbar {
                        ToolbarItem(placement: .topBarTrailing) { qualityLink(live: live, batchID: batchID) }
                    }
            }
            .modifier(BatchDailyLinks(live: live, batchID: batchID, isPad: true))
        }
    }

    /// The server checks the permission, so the role does not hide the link.
    private func qualityLink(live: AppLive, batchID: String) -> some View {
        NavigationLink {
            IPadE21QualityView(
                batchID: batchID,
                service: LiveIPadE21QualityService(api: live.api, workspace: live.workspace)
            )
        } label: {
            Label(RecipeBatchRouteText.quality(), systemImage: "checkmark.seal")
        }
        .accessibilityIdentifier(RecipeBatchRoute.qualityLinkID)
    }

    private var isPad: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    /// The toolbar actions of the recipe list: "start from template", and "new recipe" (the
    /// blank form on the iPad, the compact wizard on the iPhone).
    private var recipeActions: AnyView? {
        guard offersTemplates, live != nil else { return nil }
        return AnyView(
            HStack {
                if RecipeBatchRoute.offersWizard(isPad: isPad, offersTemplates: offersTemplates) {
                    Button {
                        showWizard = true
                    } label: {
                        Label(UiText.text("recipe_wizard.title"), systemImage: "plus")
                    }
                    .accessibilityIdentifier("recipe_batch_route.new_recipe")
                }
                if isPad {
                    Button {
                        showBlankRecipe = true
                    } label: {
                        Label(UiText.text("daily.recipe_blank"), systemImage: "plus")
                    }
                    .accessibilityIdentifier("recipe_batch_route.blank_recipe")
                    Button {
                        showOrganization = true
                    } label: {
                        Label(RecordText.text("recipe_organization.title"), systemImage: "folder")
                    }
                    .accessibilityIdentifier("recipe_batch_route.organization")
                }
                Button {
                    showTemplates = true
                } label: {
                    Label(UiText.text("recipe_wizard.start_template"), systemImage: "doc.on.doc")
                }
                .accessibilityIdentifier("recipe_batch_route.start_template")
            }
        )
    }

    @ViewBuilder
    private var wizardSheet: some View {
        if let live {
            LivePhoneE01WizardView(api: live.api, workspace: live.workspace) { refreshCount += 1 }
        }
    }

    @ViewBuilder
    private var blankRecipeSheet: some View {
        if let live {
            BlankRecipeSheet(live: live)
                .presentationSizing(.form)
        }
    }

    @ViewBuilder
    private var organizationSheet: some View {
        if let live {
            RecipeOrganizationSheet(
                service: LiveRecipeOrganizationService(api: live.api, workspace: live.workspace)
            )
        }
    }

    @ViewBuilder
    private var templateSheet: some View {
        if let live {
            RecipeTemplateSheet(
                templates: LiveRecipeTemplateService(api: live.api, workspace: live.workspace),
                editor: LiveRecipeEditorService(api: live.api, workspace: live.workspace),
                isPad: isPad,
                onCopied: { _ in refreshCount += 1 }
            )
        }
    }

    /// Finds the workspace once. A ready list is kept when the tab appears again.
    private func resolve() async {
        if case .ready = phase { return }
        guard let live else {
            phase = .unavailable
            return
        }
        phase = .loading
        do {
            guard let workspaceID = try await live.workspace.workspaceID() else {
                phase = .noWorkspace
                return
            }
            let context = try? await live.workspace.context()
            offersTemplates = RecipeBatchRoute.offersTemplates(isPad: isPad, mode: context?.mode)
            let service = LiveRecipeBatchListService(api: live.api)
            phase = .ready(RecipeBatchListStore(service: service, workspaceID: workspaceID))
        } catch is CancellationError {
            return
        } catch {
            phase = .failed
        }
    }
}

extension RecipeBatchRoute {
    nonisolated static let qualityLinkID = "batch_summary.quality"

    /// The device split is a layout rule (plan › iPhone kapsamı); the server checks permissions.
    static func offersTemplates(isPad: Bool, mode: String?) -> Bool {
        isPad || mode == "home"
    }

    /// The compact wizard is for the iPhone. `offersTemplates` is true there only in Home mode.
    static func offersWizard(isPad: Bool, offersTemplates: Bool) -> Bool {
        !isPad && offersTemplates
    }
}

/// Text for `RecipeBatchRoute`. Catalog keys are used where the catalog has the text.
/// The other texts are in the table below until the catalog has `recipe_list.*` keys.
enum RecipeBatchRouteText {
    static var labels: RecipeBatchListLabels {
        RecipeBatchListLabels(
            search: UiText.text("search.title"),
            favorites: local("favorites"),
            folder: local("folder"),
            tag: local("tag"),
            kind: UiText.text("recipe_reader.recipe_kind"),
            stage: UiText.text("batches.stage"),
            loading: UiText.text("search.loading"),
            empty: UiText.text("search.empty"),
            error: local("error"),
            retry: UiText.text("search.retry"),
            more: UiText.text("batches.load_more"),
            selectItem: local("select_item"),
            unknownStage: UiText.text("recipe_reader.water_stage_unknown"),
            stageNames: Dictionary(uniqueKeysWithValues: stageCodes.map { ($0, UiText.text("batches.\($0)")) })
        )
    }

    /// Batch stage filter. The codes are the `batch_list` `stage` values.
    static var stages: [RecipeBatchFilterOption] {
        stageCodes.map { RecipeBatchFilterOption(id: $0, label: UiText.text("batches.\($0)")) }
    }

    static var unavailable: String { local("unavailable") }

    /// Title of the E21 link in the batch summary. The catalog has no key for it yet.
    static func quality(locale: KatalogLocale = .device) -> String {
        let key = "batch_summary.quality"
        let fallback = locale == .tr ? "Kalite ve serbest bırakma" : "Quality and release"
        return UiText.text(key, locale: locale, fallback: fallback)
    }

    private static let stageCodes = [
        "planned", "brewing", "fermenting", "conditioning", "packaging", "completed", "cancelled",
    ]

    private static func local(_ key: String, locale: KatalogLocale = .device) -> String {
        let english = [
            "favorites": "Favorites only",
            "folder": "Folder",
            "tag": "Tag",
            "error": "The list could not be loaded.",
            "select_item": "Select an item",
            "unavailable": "The server connection is not configured.",
        ]
        let turkish = [
            "favorites": "Yalnız favoriler",
            "folder": "Klasör",
            "tag": "Etiket",
            "error": "Liste yüklenemedi.",
            "select_item": "Bir kayıt seç",
            "unavailable": "Sunucu bağlantısı ayarlı değil.",
        ]
        return (locale == .tr ? turkish : english)[key] ?? key
    }
}
