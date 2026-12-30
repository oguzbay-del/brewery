import SwiftUI

/// Typography rules for the iOS uplift (#2186). Flags are the unit-test surface.
enum UpliftTypography {
    /// Home keeps the in-view wordmark. The tab navigation title is hidden so the two do not compete.
    static let homeShowsWordmark = true
    static let homeShowsNavigationTitle = false
    static let homeWordmarkAccessibilityID = "app.title"

    /// E19 already has a navigation title from `PhoneLiveCompactDestination`.
    static let e19ShowsInViewTitle = false
    static let e19InViewTitleAccessibilityID = "phone.e19.title"

    /// Dynamic Type AX5: titles wrap. They are not clipped to one line.
    static let titleLineLimit: Int? = nil

    /// Two distinct section levels: headline title and subheadline / label2 secondary text.
    enum Level: String, Equatable {
        case headline
        case subheadline
    }

    static let sectionTitleLevel = Level.headline
    static let fieldLabelLevel = Level.subheadline

    static func showsNavigationTitle(for tab: AppTab) -> Bool {
        tab != .home || homeShowsNavigationTitle
    }
}

extension View {
    /// Titles wrap at Dynamic Type AX5. They are not clipped.
    func upliftTitleWrap() -> some View {
        lineLimit(UpliftTypography.titleLineLimit)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// Headline section title. Field labels use the secondary subheadline / label2 level.
struct CompactSectionHeader: View {
    let title: String

    var body: some View {
        Text(title)
            .font(.headline)
            .foregroundStyle(DemlemeColor.label)
            .upliftTitleWrap()
            .accessibilityAddTraits(.isHeader)
    }
}

/// Card label and value. The value is trailing and uses tabular digits.
struct CompactLabeledValue: View {
    let label: String
    let value: String

    static let usesLabeledContent = true
    static let usesMonospacedDigits = true

    var body: some View {
        LabeledContent {
            Text(value)
                .font(.subheadline.monospacedDigit())
                .foregroundStyle(DemlemeColor.label)
                .multilineTextAlignment(.trailing)
                .upliftTitleWrap()
        } label: {
            Text(label)
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
                .upliftTitleWrap()
        }
    }
}

struct PhoneCompactScreen: View {
    let presentation: PhoneCompactPresentation
    var onToolRequest: ((PhoneE16ToolRequest) -> Void)?
    let onAction: (PhoneCompactAction) -> Void
    var e17Loader: PhoneE17IngredientLoading?
    var onCompleteTodayTask: ((PhoneCompactAction) async throws -> Void)?
    var e12Loader: (any PhoneE12WaterLoading)?
    var calibration: CalibrationSuggestionModel?

    var body: some View {
        if presentation.screen == .e12, let e12Loader {
            PhoneE12CompactView(loader: e12Loader)
        } else if presentation.screen == .e13 {
            PhoneE13CompactView()
        } else if presentation.screen == .e17, let e17Loader {
            PhoneE17CompactView(loader: e17Loader)
        } else if presentation.screen == .e15 {
            PhoneE15CompactView(
                presentation: PhoneE15Presentation(
                    title: presentation.title,
                    fields: e15Fields,
                    actions: presentation.permittedActions
                ),
                onAction: onAction,
                calibration: calibration
            )
        } else if presentation.screen == .e20 {
            PhoneE20CompactView(presentation: presentation)
        } else if presentation.screen == .e25 {
            PhoneE25CompactView(presentation: presentation)
        } else if presentation.screen == .e19 {
            PhoneE19CompactView(
                presentation: presentation,
                showsInViewTitle: UpliftTypography.e19ShowsInViewTitle,
                onCompleteTask: completeTodayTask
            )
        } else if PhoneScreenScope.hasAdapter(for: presentation.screen) {
            adapterContent
        } else {
            PhoneStateView(
                content: PhoneStateContent(
                    kind: .empty,
                    title: presentation.title,
                    message: PhoneMoreText.text("empty_message")
                ),
                action: nil
            )
        }
    }

    @ViewBuilder
    private var adapterContent: some View {
        switch presentation.screen {
        case .e22:
            PhoneE22CompactView(presentation: presentation, onAction: onAction)
        case .e16:
            PhoneE16CompactView(results: toolResults, perform: performToolRequest)
        case .e48:
            PhoneE48CompactView()
        default:
            PhoneCompactContent(
                screen: presentation.screen,
                title: presentation.title,
                sections: presentation.sections,
                actions: presentation.permittedActions,
                onAction: onAction
            )
        }
    }

    private var toolResults: [PhoneE16ToolResult] {
        presentation.sections.flatMap { section in
            section.fields.map { field in
                PhoneE16ToolResult(id: field.id, title: field.label, value: field.value)
            }
        }
    }

    private func performToolRequest(_ request: PhoneE16ToolRequest) {
        if let onToolRequest {
            onToolRequest(request)
        } else {
            onAction(request.action)
        }
    }

    private var completeTodayTask: (PhoneCompactAction) async throws -> Void {
        if let onCompleteTodayTask {
            return onCompleteTodayTask
        }
        return { action in
            onAction(action)
        }
    }

    private var e15Fields: [PhoneE15Field] {
        presentation.sections.flatMap { section in
            section.fields.map { field in
                PhoneE15Field(id: field.id, label: field.label, value: field.value)
            }
        }
    }
}

struct PhoneCompactContent: View {
    let screen: PhoneScreenKey
    let title: String
    let sections: [PhoneCompactSection]
    let actions: [PhoneCompactAction]
    let onAction: (PhoneCompactAction) -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                Text(title)
                    .font(.title2.bold())
                    .upliftTitleWrap()
                    .accessibilityAddTraits(.isHeader)
                    .accessibilityIdentifier("phone.\(screenID).title")

                ForEach(sections) { section in
                    compactSection(section)
                }

                ForEach(actions) { action in
                    Button {
                        onAction(action)
                    } label: {
                        Label {
                            Text(action.title)
                        } icon: {
                            if let systemImage = action.systemImage {
                                Image(systemName: systemImage)
                            }
                        }
                    }
                    .buttonStyle(.gristoraPrimary)
                    .accessibilityIdentifier("phone.\(screenID).action.\(action.id)")
                }
            }
            .padding(DemlemeMetric.space4)
        }
        .background(DemlemeColor.bg.ignoresSafeArea())
        .accessibilityIdentifier("phone.\(screenID).screen")
    }

    private var screenID: String { screen.rawValue.lowercased() }

    @ViewBuilder
    private func compactSection(_ section: PhoneCompactSection) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            CompactSectionHeader(title: section.title)
            ForEach(section.fields) { field in
                CompactLabeledValue(label: field.label, value: field.value)
                    .accessibilityIdentifier("phone.\(screenID).field.\(field.id)")
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
    }
}
