import SwiftUI

/// Kind, volume, efficiency, version and status line of a recipe version. Display only.
struct RecipeVersionHeader: View {
    let document: RecipeVersionDocument?

    var body: some View {
        if let document {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(parts(document).joined(separator: " · "))
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
                StatusBadge(
                    tone: document.isDraft ? .info : .ok,
                    label: RecipeEditorText.status(document.status),
                    systemImage: document.isDraft ? "pencil.circle" : "checkmark.seal"
                )
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("recipe_editor.header")
        }
    }

    private func parts(_ document: RecipeVersionDocument) -> [String] {
        var parts: [String] = []
        if let kind = document.kind {
            parts.append(UiText.text("recipe_wizard.kind_\(kind)", fallback: kind))
        }
        if let volume = document.batchVolumeL {
            parts.append(UiText.quantity(volume, unitCode: "l"))
        }
        if let efficiency = document.efficiencyPct {
            parts.append("\(RecipeEditorText.catalog("recipe_reader.efficiency")) \(UiText.number(efficiency))")
        }
        if let number = document.number {
            parts.append(RecipeEditorText.catalog("recipe_reader.version", ["number": String(number)]))
        }
        return parts
    }
}

/// The server figures of the open version (inspector on the iPad, top of the iPhone reader).
struct RecipeFiguresPanel: View {
    let figures: [RecipeFigure]

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(RecipeEditorText.text("figures"))
                .font(.headline)
                .accessibilityAddTraits(.isHeader)
            if figures.isEmpty {
                Text(RecipeEditorText.text("no_figures"))
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityIdentifier("recipe_editor.no_figures")
            } else {
                ForEach(figures) { figure in
                    LabeledContent(RecipeEditorText.catalog(figure.labelKey)) {
                        Text(figure.text())
                            .font(.body.monospacedDigit().weight(.semibold))
                    }
                    .accessibilityIdentifier("recipe_editor.figure.\(figure.id)")
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// One ingredient line: name, amount and time as the server or the user wrote them.
struct RecipeLineRow: View {
    let section: RecipeLineSection
    let line: RecipeLine

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space3) {
            Text(RecipeEditorText.lineName(line))
                .foregroundStyle(DemlemeColor.label)
                .frame(maxWidth: .infinity, alignment: .leading)
            if section.hasTime, let time = line.timeMin {
                Text("\(UiText.number(time))\u{00A0}\(UiText.unitSymbol("min"))")
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
            if let amount = line.amount {
                Text(section == .miscs ? UiText.number(amount) : UiText.quantity(amount, unitCode: "kg"))
                    .font(.body.monospacedDigit())
            }
        }
        .accessibilityElement(children: .combine)
    }
}
