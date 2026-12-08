import Capacitor
import FirebaseCore
import Security

@objc(OOSNotificationSetupPlugin)
public class NotificationSetupPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OOSNotificationSetupPlugin"
    public let jsName = "OOSNotificationSetup"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise)
    ]

    @objc func status(_ call: CAPPluginCall) {
        // This is a readiness check only: it neither asks for permission nor registers for push.
        let options = FirebaseApp.app()?.options
        call.resolve(["configured": options != nil && options?.bundleID == Bundle.main.bundleIdentifier])
    }
}

@objc(OOSBackendPlugin)
public class AWSBackendPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OOSBackendPlugin"
    public let jsName = "OOSBackend"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "token", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "installation", returnType: CAPPluginReturnPromise)
    ]
    @objc func token(_ call: CAPPluginCall) {
        Task { do { call.resolve(["token": try await AppBackend.token(refresh: call.getBool("refresh") ?? false)]) }
            catch { call.reject("Apple app verification failed.", nil, error) } }
    }
    @objc func installation(_ call: CAPPluginCall) {
        Task { do {
            let identity = try await AWSAlertIdentity.shared.identity()
            call.resolve(["id":identity.installationId.uuidString.lowercased(), "token":identity.token])
        } catch { call.reject("Could not verify this alert installation.", nil, error) } }
    }
}

private actor AWSAlertIdentity {
    struct Identity: Codable {
        let installationId: UUID
        let token: String
    }
    static let shared = AWSAlertIdentity()
    private var pending: Task<Identity, Error>?
    func identity() async throws -> Identity {
        if let pending { return try await pending.value }
        let query: [String: Any] = [kSecClass as String:kSecClassGenericPassword,
            kSecAttrService as String:"live.outofsight.aws-alerts", kSecAttrAccount as String:"installation"]
        var stored: CFTypeRef?
        let code = SecItemCopyMatching(query.merging([kSecReturnData as String:true]) { _, value in value } as CFDictionary, &stored)
        if code == errSecSuccess, let data = stored as? Data { return try JSONDecoder().decode(Identity.self, from:data) }
        guard code == errSecItemNotFound else { throw URLError(.userAuthenticationRequired) }
        let task = Task { () throws -> Identity in
            var request = URLRequest(url: URL(string: AppBackend.baseURL + "/installations")!)
            request.httpMethod = "POST"
            request.setValue(try await AppBackend.token(), forHTTPHeaderField:"X-Firebase-AppCheck")
            let (data,response) = try await URLSession.shared.data(for:request)
            guard (response as? HTTPURLResponse)?.statusCode == 201 else { throw URLError(.badServerResponse) }
            let identity = try JSONDecoder().decode(Identity.self, from:data)
            guard !identity.token.isEmpty else { throw URLError(.cannotDecodeContentData) }
            let item = query.merging([kSecValueData as String:data, kSecAttrAccessible as String:kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { _, value in value }
            guard SecItemAdd(item as CFDictionary,nil) == errSecSuccess else { throw URLError(.cannotWriteToFile) }
            return identity
        }
        pending = task
        defer { pending = nil }
        return try await task.value
    }
}
