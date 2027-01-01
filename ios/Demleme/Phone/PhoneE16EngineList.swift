import SwiftUI

/// The iPhone list of the E16 tools with a generic form. Each tool opens its own screen.
struct PhoneE16EngineList: View {
    let service: any E16EngineService

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(E16EngineText.catalog("more_tools") ?? "")
                .font(.headline)
                .accessibilityAddTraits(.isHeader)
            ForEach(E16EngineGroup.allCases) { group in
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(E16EngineText.group(group))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityAddTraits(.isHeader)
                    ForEach(group.tools) { tool in
                        link(tool)
                    }
                }
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd)
        )
        .accessibilityIdentifier("phone.e16.more")
    }

    private func link(_ tool: E16EngineTool) -> some View {
        NavigationLink {
            ScrollView {
                E16EngineToolView(tool: tool, service: service)
                    .padding(DemlemeMetric.space4)
            }
            .background(DemlemeColor.bg.ignoresSafeArea())
            .navigationTitle(E16EngineText.tool(tool))
            .navigationBarTitleDisplayMode(.inline)
        } label: {
            Text(E16EngineText.tool(tool))
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, minHeight: DemlemeMetric.tapMin, alignment: .leading)
        }
        .accessibilityIdentifier("phone.e16.more.\(tool.rawValue)")
    }
}
