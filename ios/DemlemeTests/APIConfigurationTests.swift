import Foundation
import Testing

@testable import Demleme

/// File-private matchers keep the `throws:` closures small and avoid a
/// dependency on `APIConfiguration.ConfigurationError` being `Equatable`.
private func isMissingBaseURL(_ error: any Error) -> Bool {
    guard let configurationError = error as? APIConfiguration.ConfigurationError else {
        return false
    }
    if case .missingBaseURL = configurationError {
        return true
    }
    return false
}

private func isInvalidBaseURL(_ error: any Error, original: String) -> Bool {
    guard let configurationError = error as? APIConfiguration.ConfigurationError else {
        return false
    }
    guard case .invalidBaseURL(let value) = configurationError else {
        return false
    }
    return value == original
}

@Suite("APIConfiguration base URL validation")
struct APIConfigurationTests {
    @Test("Accepts a valid HTTP base URL with a host")
    func acceptsValidHTTPBaseURL() throws {
        let raw = "http://localhost:8080"
        let url = try APIConfiguration.baseURL(infoDictionary: [APIConfiguration.baseURLKey: raw])

        #expect(url.absoluteString == raw)
        #expect(url.scheme == "http")
        #expect(url.host == "localhost")
        #expect(url.port == 8080)
    }

    @Test("Accepts a valid HTTPS base URL with a host")
    func acceptsValidHTTPSBaseURL() throws {
        let raw = "https://api.example.com"
        let url = try APIConfiguration.baseURL(infoDictionary: [APIConfiguration.baseURLKey: raw])

        #expect(url.absoluteString == raw)
        #expect(url.scheme == "https")
        #expect(url.host == "api.example.com")
    }

    @Test("Throws missingBaseURL when the info dictionary is nil")
    func throwsMissingBaseURLForNilDictionary() {
        #expect {
            _ = try APIConfiguration.baseURL(infoDictionary: nil)
        } throws: { error in
            isMissingBaseURL(error)
        }
    }

    @Test("Throws missingBaseURL when the base URL key is absent")
    func throwsMissingBaseURLForMissingKey() {
        #expect {
            _ = try APIConfiguration.baseURL(infoDictionary: [:])
        } throws: { error in
            isMissingBaseURL(error)
        }
    }

    @Test("Throws missingBaseURL for an empty string")
    func throwsMissingBaseURLForEmptyString() {
        #expect {
            _ = try APIConfiguration.baseURL(infoDictionary: [APIConfiguration.baseURLKey: ""])
        } throws: { error in
            isMissingBaseURL(error)
        }
    }

    @Test("Throws missingBaseURL for a whitespace-only string")
    func throwsMissingBaseURLForWhitespaceOnlyString() {
        #expect {
            _ = try APIConfiguration.baseURL(infoDictionary: [APIConfiguration.baseURLKey: "  \n\t "])
        } throws: { error in
            isMissingBaseURL(error)
        }
    }

    @Test("Throws invalidBaseURL for a non-HTTP scheme")
    func throwsInvalidBaseURLForFTPScheme() {
        let raw = "ftp://example.com"
        #expect {
            _ = try APIConfiguration.baseURL(infoDictionary: [APIConfiguration.baseURLKey: raw])
        } throws: { error in
            isInvalidBaseURL(error, original: raw)
        }
    }

    @Test("Throws invalidBaseURL for an HTTPS URL without a host")
    func throwsInvalidBaseURLForHTTPSWithoutHost() {
        let raw = "https://"
        #expect {
            _ = try APIConfiguration.baseURL(infoDictionary: [APIConfiguration.baseURLKey: raw])
        } throws: { error in
            isInvalidBaseURL(error, original: raw)
        }
    }
}
