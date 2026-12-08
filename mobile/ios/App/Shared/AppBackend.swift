// Generated from the public iOS endpoint in mobile/ios-backend.json.
import Foundation
#if OOS_APPLICATION
import FirebaseCore
import FirebaseAppCheck
#endif

enum AppBackend {
    static let baseURL = "https://d2izaq511vfml5.cloudfront.net/api"
    private struct CachedToken: Codable {
        let token: String
        let expiration: Date
    }
    private static var tokenFile: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.live.outofsight.app")?
            .appendingPathComponent("Library/Caches/oos-attestation")
    }

    static func token(refresh: Bool = false) async throws -> String {
        #if OOS_APPLICATION
        guard FirebaseApp.app() != nil else { throw URLError(.userAuthenticationRequired) }
        let result = try await AppCheck.appCheck().token(forcingRefresh: refresh)
        if let file = tokenFile, (try? JSONDecoder().decode(CachedToken.self, from: Data(contentsOf: file)))?.token != result.token {
            let entry = CachedToken(token: result.token, expiration: result.expirationDate)
            try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
            try? JSONEncoder().encode(entry).write(to: file, options: [.atomic,.completeFileProtectionUntilFirstUserAuthentication])
        }
        return result.token
        #else
        // App Attest identifies the main app. Widgets reuse only its unexpired proof.
        guard let file = tokenFile, let data = try? Data(contentsOf: file),
              let entry = try? JSONDecoder().decode(CachedToken.self, from: data),
              entry.expiration.timeIntervalSinceNow > 5 else { throw URLError(.userAuthenticationRequired) }
        return entry.token
        #endif
    }

    static func aircraftRequest(stateCode: String, now: Date = Date()) async throws -> URLRequest {
        var url = URLComponents(string: baseURL + "/aircraft")!
        url.queryItems = [URLQueryItem(name: "state", value: stateCode),
                          URLQueryItem(name: "_", value: String(Int(now.timeIntervalSince1970 * 1000)))]
        var request = URLRequest(url: url.url!, cachePolicy: .reloadIgnoringLocalCacheData)
        request.setValue(try await token(), forHTTPHeaderField: "X-Firebase-AppCheck")
        return request
    }
}
