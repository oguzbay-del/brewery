import Foundation

/// A help article of E63. The text comes with the app: `sozlesme/yardim/yardim.json` is the
/// source of `HelpArticlesData` and of the web articles. The server has no help search.
struct HelpArticle: Identifiable, Hashable, Sendable {
    let id: String
    let title: String
    let body: [String]
    let keywords: [String]
}

/// Search on the device. The web client has the same rules (`helpSearch.ts`).
enum HelpSearch {
    static func articles(locale: KatalogLocale = .device) -> [HelpArticle] {
        locale == .tr ? HelpArticlesData.tr : HelpArticlesData.en
    }

    /// Text without case and accents. All forms of the letter i (`I`, `İ`, `ı`, `i`) become `i`, so
    /// `IBU`, `ıbu` and `ibu` are equal in Turkish and in English.
    static func fold(_ text: String) -> String {
        text.folding(
            options: [.caseInsensitive, .diacriticInsensitive],
            locale: Locale(identifier: "en_US_POSIX")
        )
        .replacingOccurrences(of: "ı", with: "i")
    }

    /// True when each word of `query` is in one of `texts`. An empty query matches.
    static func matches(_ query: String, in texts: [String]) -> Bool {
        let content = fold(texts.joined(separator: "\n"))
        return fold(query).split(whereSeparator: \.isWhitespace).allSatisfy { content.contains($0) }
    }

    /// The first articles, so that the requests stay near the top. A search or the user opens the
    /// whole list.
    static func shortList(_ articles: [HelpArticle], isSearching: Bool, showsAll: Bool) -> [HelpArticle] {
        isSearching || showsAll ? articles : Array(articles.prefix(3))
    }

    /// The articles that match. A match in the title comes first; the other order does not change.
    static func results(_ query: String, in articles: [HelpArticle]) -> [HelpArticle] {
        let found = articles.filter { matches(query, in: [$0.title] + $0.keywords + $0.body) }
        return found.filter { matches(query, in: [$0.title]) }
            + found.filter { !matches(query, in: [$0.title]) }
    }
}
