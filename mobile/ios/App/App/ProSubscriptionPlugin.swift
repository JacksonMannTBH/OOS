import UIKit
import StoreKit
import Capacitor

#if DEBUG || OOS_ELITE

// StoreKit purchases are verified again by AWS before rider sharing is enabled.

@objc(OOSProPlugin)
public class ProSubscriptionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OOSProPlugin"
    public let jsName = "OOSPro"
    public let pluginMethods: [CAPPluginMethod] = {
        var methods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manage", returnType: CAPPluginReturnPromise)
        ]
        #if DEBUG
        methods.append(CAPPluginMethod(name: "setTestingPlan", returnType: CAPPluginReturnPromise))
        #endif
        return methods
    }()
    @objc func status(_ call: CAPPluginCall) {
        Task { @MainActor in
            await ProSubscriptionSession.shared.refresh()
            call.resolve(ProSubscriptionSession.shared.payload)
        }
    }
    @objc func purchase(_ call: CAPPluginCall) {
        Task { @MainActor in
            do { call.resolve(try await ProSubscriptionSession.shared.purchase()) }
            catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func restore(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                try await ProSubscriptionSession.shared.restore()
                call.resolve(ProSubscriptionSession.shared.payload)
            } catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func manage(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else {
                call.reject("Please reopen the app and try again."); return
            }
            do { try await AppStore.showManageSubscriptions(in: scene); call.resolve() }
            catch { call.reject(error.localizedDescription) }
        }
    }
    #if DEBUG
    @objc func setTestingPlan(_ call: CAPPluginCall) {
        Task { @MainActor in
            #if DEBUG
            guard let plan = call.getString("plan"), ["free", "elite", "store"].contains(plan) else {
                call.reject("Choose Free or Elite."); return
            }
            ProSubscriptionSession.shared.setTestingPlan(plan)
            await ProSubscriptionSession.shared.refresh()
            call.resolve(ProSubscriptionSession.shared.payload)
            #else
            call.reject("Development testing is unavailable.")
            #endif
        }
    }
    #endif
}

@MainActor
final class ProSubscriptionSession {
    static let shared = ProSubscriptionSession()
    static let productID = "live.outofsight.elite.monthly"
    private(set) var elite = false
    private var product: Product?
    private var expiration: Date?
    private var serverExpiration: Date?
    private var lastSyncedTransaction: UInt64?
    private var lastSync = Date.distantPast
    private var syncFailed = false
    private var updates: Task<Void, Never>?
    private var foregroundObserver: NSObjectProtocol?
    private var expirationTask: Task<Void, Never>?
    private var refreshing: Task<Void, Never>?
    private var purchasing = false
    private let testingKey = "oos.pro.development.plan"
    private var testingPlan: String {
        #if DEBUG
        return UserDefaults.standard.string(forKey: testingKey) ?? "store"
        #else
        return "store"
        #endif
    }
    private init() {
        #if DEBUG
        if UserDefaults.standard.string(forKey: testingKey) == "pro" {
            UserDefaults.standard.set("free", forKey: testingKey)
        }
        if let plan = ProcessInfo.processInfo.environment["OOS_DEVELOPMENT_MEMBERSHIP"], ["free", "elite", "store"].contains(plan) {
            UserDefaults.standard.set(plan, forKey: testingKey)
        }
        #endif
        updates = Task { [weak self] in
            for await result in StoreKit.Transaction.updates {
                guard let self else { return }
                if case .verified(let transaction) = result, transaction.productID == Self.productID {
                    do {
                        try await self.synchronize(result)
                        await transaction.finish()
                    } catch { self.syncFailed = true }
                }
                await self.refresh()
            }
        }
        foregroundObserver = NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification,
            object: nil, queue: .main) { [weak self] _ in Task { @MainActor in await self?.refresh() } }
    }
    #if DEBUG
    func setTestingPlan(_ plan: String) { UserDefaults.standard.set(plan, forKey: testingKey) }
    #endif

    // Neither signed purchase proofs nor the installation capability enter JavaScript.
    private func synchronize(_ result: VerificationResult<StoreKit.Transaction>) async throws {
        guard case .verified(let transaction) = result, transaction.productID == Self.productID else {
            throw failure("The purchase could not be verified.")
        }
        _ = try await RiderSharingSession.shared.request(method: "POST", path: "profile")
        let response = try await RiderSharingSession.shared.request(method: "POST", path: "subscription", body: ["signedTransaction": result.jwsRepresentation])
        guard let profile = response["profile"] as? [String: Any] else { throw failure("Elite activation is temporarily unavailable. Please try Restore Purchases.") }
        serverExpiration = (profile["eliteUntil"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) }
        RiderSharingSession.shared.apply(profile: profile)
        lastSyncedTransaction = transaction.id; lastSync = Date(); syncFailed = false
    }
    func refresh() async {
        if let refreshing { await refreshing.value; return }
        let task = Task { await performRefresh() }
        refreshing = task
        await task.value
        refreshing = nil
    }
    private func performRefresh() async {
        if product == nil { product = try? await Product.products(for: [Self.productID]).first }
        var entitled = false
        for await result in StoreKit.Transaction.currentEntitlements {
            guard case .verified(let transaction) = result, transaction.productID == Self.productID,
                  transaction.revocationDate == nil, !transaction.isUpgraded else { continue }
            if lastSyncedTransaction != transaction.id || Date().timeIntervalSince(lastSync) >= 300 || syncFailed {
                do { try await synchronize(result); await transaction.finish() }
                catch { syncFailed = true }
            }
            entitled = (serverExpiration ?? .distantPast) > Date()
        }
        elite = entitled
        expiration = entitled ? serverExpiration : nil
        #if DEBUG
        if testingPlan != "store" { elite = testingPlan == "elite"; expiration = nil }
        #endif
        RiderSharingSession.shared.setMembership(elite)
        expirationTask?.cancel()
        if let expiration, expiration > Date() {
            let delay = min(expiration.timeIntervalSinceNow + 1, 86400)
            expirationTask = Task { [weak self] in
                try? await Task.sleep(nanoseconds: UInt64(max(1, delay) * 1_000_000_000))
                guard !Task.isCancelled else { return }
                await self?.refresh()
            }
        }
    }
    var payload: [String: Any] {
        var value: [String: Any] = ["ready": true, "pro": elite, "elite": elite, "development": false,
            "testingPlan": testingPlan, "productAvailable": product != nil && testingPlan == "store",
            "trialEligible": false, "displayPrice": product?.displayPrice as Any? ?? NSNull(),
            "expiresAt": expiration.map { $0.timeIntervalSince1970 * 1000 } as Any? ?? NSNull()]
        #if DEBUG
        value["development"] = testingPlan != "store"
        #endif
        return value
    }
    func restore() async throws {
        try await AppStore.sync()
        #if DEBUG
        UserDefaults.standard.set("store", forKey: testingKey)
        #endif
        lastSync = .distantPast
        await refresh()
        if syncFailed { throw failure("Apple restored your purchase, but Elite activation could not finish. Please try again.") }
    }
    func purchase() async throws -> [String: Any] {
        guard !purchasing else { throw failure("A purchase is already in progress.") }
        guard testingPlan == "store" else { throw failure("Choose StoreKit testing to test an Apple purchase.") }
        purchasing = true
        defer { purchasing = false }
        guard let product = try await Product.products(for: [Self.productID]).first, product.type == .autoRenewable else {
            throw failure("Subscriptions are temporarily unavailable. Please try again.")
        }
        self.product = product
        let response = try await RiderSharingSession.shared.request(method: "POST", path: "profile")
        guard let profile = response["profile"] as? [String: Any], let id = profile["id"] as? String,
              let accountToken = UUID(uuidString: id) else { throw failure("Elite could not prepare your purchase. Please try again.") }
        switch try await product.purchase(options: [.appAccountToken(accountToken)]) {
        case .success(let result):
            guard case .verified(let transaction) = result, transaction.productID == Self.productID else {
                throw failure("The purchase could not be verified. Please try Restore Purchases.")
            }
            do { try await synchronize(result) }
            catch { throw failure("Apple completed your purchase. Elite activation is still pending; please try Restore Purchases. You will not be charged again.") }
            await transaction.finish()
            await refresh()
            return payload
        case .pending:
            var result = payload; result["outcome"] = "pending"; return result
        case .userCancelled:
            var result = payload; result["outcome"] = "cancelled"; return result
        @unknown default: throw failure("The purchase could not be completed.")
        }
    }
    private func failure(_ message: String) -> NSError {
        NSError(domain: "OOS.Elite", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }
}

#endif
