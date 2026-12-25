import SwiftUI

/// One help article (E63), with the way to a support request when it does not help.
struct HelpArticleView: View {
    let article: HelpArticle
    let text: SupportScreenText
    let openRequest: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                Text(article.title)
                    .font(.title2.bold())
                    .foregroundStyle(DemlemeColor.label)
                    .accessibilityAddTraits(.isHeader)
                ForEach(Array(article.body.enumerated()), id: \.offset) { _, paragraph in
                    Text(paragraph)
                        .font(.body)
                        .foregroundStyle(DemlemeColor.label)
                }
                Text(text.articleFooter)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                Button(text.newRequestButton, action: openRequest)
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("support.article.create")
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .navigationTitle(text.helpTitle)
        .navigationBarTitleDisplayMode(.inline)
        .background(DemlemeColor.bg.ignoresSafeArea())
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("support.article.\(article.id)")
    }
}
