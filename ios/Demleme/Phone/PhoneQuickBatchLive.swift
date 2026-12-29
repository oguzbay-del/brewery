import SwiftUI

/// Reads the recipe versions that the quick batch form can start (E46).
protocol PhoneQuickBatchRecipeLoading: Sendable {
    func recipes() async throws -> [PhoneQuickBatchRecipeOption]
}

/// `recipe_list` for the quick batch form. `batch_create` accepts only an approved version,
/// so a recipe without one is not an option.
struct LivePhoneQuickBatchRecipeLoader: PhoneQuickBatchRecipeLoading {
    let api: APIClient
    let workspace: WorkspaceResolver

    func recipes() async throws -> [PhoneQuickBatchRecipeOption] {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        var options: [PhoneQuickBatchRecipeOption] = []
        var cursor: String?
        repeat {
            let data = try await page(workspaceID: workspaceID, cursor: cursor)
            options += Self.options(try PhoneLiveRead.items(data))
            cursor = try PhoneLiveRead.object(data)["next_cursor"] as? String
        } while cursor != nil
        return options
    }

    private func page(workspaceID: String, cursor: String?) async throws -> Data {
        let api = api
        return try await PhoneLiveRead.capture {
            let output = try await api.client.recipe_list(
                .init(path: .init(workspace_id: workspaceID), query: .init(limit: 200, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    static func options(_ rows: [[String: Any]]) -> [PhoneQuickBatchRecipeOption] {
        rows.compactMap { row in
            guard let versionID = row["approved_version_id"] as? String,
                  let name = row["name"] as? String
            else { return nil }
            return PhoneQuickBatchRecipeOption(id: versionID, title: name)
        }
    }
}

/// E46 (`pane-pb`) on the iPhone: loads the approved recipes, starts one batch with
/// `batch_create` and shows the batch code. The server computes all values.
struct PhoneLiveQuickBatchDestination: View {
    let loader: any PhoneQuickBatchRecipeLoading
    let service: any BatchStartService

    @State private var recipes: [PhoneQuickBatchRecipeOption]?
    @State private var loadFailed = false
    @State private var attempt = 0
    @State private var startedCode: String?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        content
            .task(id: attempt) { await load() }
            .alert(
                PhoneMoreText.text("quick_batch_created", ["code": startedCode ?? ""]),
                isPresented: Binding(get: { startedCode != nil }, set: { if !$0 { startedCode = nil } })
            ) {
                Button(PhoneMoreText.text("quick_batch_ok")) { dismiss() }
            }
        .newRetryDraft("batch_create")
    }

    @ViewBuilder
    private var content: some View {
        if let recipes {
            PhoneQuickBatchView(
                presentation: Self.presentation(recipes: recipes),
                start: { @MainActor recipeVersionID in
                    let result = try await service.start(BatchStartRequest(recipeVersionID: recipeVersionID))
                    startedCode = result.code
                }
            )
        } else if loadFailed {
            Callout(
                tone: .error,
                title: PhoneMoreText.text("error"),
                action: CalloutAction(title: PhoneMoreText.text("retry")) { attempt += 1 }
            )
            .padding(DemlemeMetric.space4)
            .frame(maxHeight: .infinity, alignment: .top)
            .accessibilityIdentifier("phone.e46.load_error")
        } else {
            ProgressView(UiText.text("daily.loading"))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("phone.e46.loading")
        }
    }

    static func presentation(
        recipes: [PhoneQuickBatchRecipeOption],
        locale: KatalogLocale = .device
    ) -> PhoneQuickBatchPresentation {
        PhoneQuickBatchPresentation(
            screen: .e46,
            title: PhoneMoreText.text("quick_batch_title", locale: locale),
            recipePickerLabel: PhoneMoreText.text("quick_batch_recipe", locale: locale),
            emptyMessage: PhoneMoreText.text("quick_batch_empty", locale: locale),
            submittingMessage: PhoneMoreText.text("quick_batch_submitting", locale: locale),
            errorMessage: PhoneMoreText.text("quick_batch_error", locale: locale),
            recipes: recipes,
            startAction: PhoneCompactAction(
                id: "start",
                title: PhoneMoreText.text("quick_batch_start", locale: locale),
                systemImage: "play.fill",
                capability: .startBatch
            )
        )
    }

    private func load() async {
        loadFailed = false
        do {
            recipes = try await loader.recipes()
        } catch is CancellationError {
            return
        } catch {
            loadFailed = true
        }
    }
}

/// The iPhone Home toolbar entry of the quick batch form.
struct PhoneQuickBatchLink: View {
    let live: AppLive

    var body: some View {
        NavigationLink {
            PhoneLiveQuickBatchDestination(
                loader: LivePhoneQuickBatchRecipeLoader(api: live.api, workspace: live.workspace),
                service: LiveBatchStartService(api: live.api, workspace: live.workspace)
            )
        } label: {
            Label(PhoneMoreText.text("quick_batch_title"), systemImage: "play.circle")
                .labelStyle(.titleAndIcon)
        }
        .frame(minWidth: UpliftLabels.minTap, minHeight: UpliftLabels.minTap)
        .accessibilityLabel(PhoneMoreText.text("quick_batch_start"))
        .accessibilityHint(Self.startHint)
        .accessibilityIdentifier("shell.phone_quick_batch")
    }

    private static var startHint: String {
        KatalogLocale.device == .tr
            ? "Onaylı bir tariften hızlı parti formunu açar."
            : "Opens the quick batch form for an approved recipe."
    }
}
