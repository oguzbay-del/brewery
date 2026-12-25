@testable import Demleme
import Testing

struct HelpSearchTests {
    private let turkish = HelpSearch.articles(locale: .tr)
    private let english = HelpSearch.articles(locale: .en)

    @Test("Both languages have the same articles, and each has text")
    func articlesInBothLanguages() {
        #expect(!turkish.isEmpty)
        #expect(turkish.map(\.id) == english.map(\.id))
        #expect(Set(turkish.map(\.id)).count == turkish.count)
        for article in turkish + english {
            #expect(!article.title.isEmpty)
            #expect(!article.body.isEmpty)
        }
    }

    @Test("An empty query gives all articles in their order", arguments: ["", "  "])
    func emptyQuery(query: String) {
        #expect(HelpSearch.results(query, in: turkish) == turkish)
    }

    @Test("All forms of the letter i are equal", arguments: ["IBU", "ıbu", "ibu", "İBU"])
    func turkishLetterI(query: String) {
        #expect(HelpSearch.results(query, in: turkish).first?.id == "ibu-calculation")
        #expect(HelpSearch.results(query, in: english).first?.id == "ibu-calculation")
    }

    @Test("Accents and case do not matter", arguments: ["ŞERBETÇİOTU", "serbetciotu", "şerbetçiotu"])
    func accents(query: String) {
        #expect(HelpSearch.results(query, in: turkish).map(\.id).contains("ibu-calculation"))
    }

    @Test("Each word must match")
    func allWords() {
        #expect(HelpSearch.results("destek erişim 72", in: turkish).first?.id == "support-access")
        #expect(HelpSearch.results("support xylophone", in: english).isEmpty)
    }

    @Test("A match in the title comes first")
    func titleFirst() {
        #expect(HelpSearch.results("delete", in: english).map(\.id).prefix(2) == ["recently-deleted", "delete-account"])
    }

    @Test("A search opens the whole article list")
    func shortList() {
        #expect(HelpSearch.shortList(turkish, isSearching: false, showsAll: false) == Array(turkish.prefix(3)))
        #expect(HelpSearch.shortList(turkish, isSearching: true, showsAll: false) == turkish)
        #expect(HelpSearch.shortList(turkish, isSearching: false, showsAll: true) == turkish)
    }

    @MainActor
    @Test("The iPhone list tells apart no request and no match")
    func phoneEmptyText() {
        let text = SupportScreenText.app(locale: .en)
        #expect(PhoneSupportDestination.listText(text).emptyMessage == text.emptyMessage)
        #expect(PhoneSupportDestination.listText(text, isSearching: true).emptyMessage == text.noRequestMatch)
    }
}
