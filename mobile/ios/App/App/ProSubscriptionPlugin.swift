import UIKit
import StoreKit
import Capacitor

#if DEBUG || OOS_ELITE || OOS_ELITE_TESTING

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
        #if DEBUG || OOS_ELITE_TESTING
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
            do { call.resolve(try await ProSubscriptionSession.shared.purchase(productID: call.getString("productId") ?? ProSubscriptionSession.productID)) }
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
        #if OOS_ELITE_TESTING
        call.reject("Apple purchases are disconnected in this testing build.")
        #else
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else {
                call.reject("Please reopen the app and try again."); return
            }
            do { try await AppStore.showManageSubscriptions(in: scene); call.resolve() }
            catch { call.reject(error.localizedDescription) }
        }
        #endif
    }
    #if DEBUG || OOS_ELITE_TESTING
    @objc func setTestingPlan(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let plan = call.getString("plan"), ["free", "elite", "store"].contains(plan) else {
                call.reject("Choose Free or Elite."); return
            }
            do {
                try await ProSubscriptionSession.shared.setTestingPlan(plan)
                await ProSubscriptionSession.shared.refresh()
                call.resolve(ProSubscriptionSession.shared.payload)
            } catch { call.reject(error.localizedDescription) }
        }
    }
    #endif
}

@MainActor
final class ProSubscriptionSession {
    static let shared = ProSubscriptionSession()
    static let productID = "live.outofsight.elite.monthly"
    static let productIDs: Set<String> = Set([productID] + [15, 20, 25, 30, 35, 40, 45, 50].map {
        "live.outofsight.elite.monthly.support\($0)"
    })
    private(set) var elite = false
    private var products: [Product] = []
    private var productError: String?
    private var expiration: Date?
    private var serverExpiration: Date?
    private var lastSyncedTransaction: UInt64?
    private var lastSync = Date.distantPast
    private var syncFailed = false
    private var appearanceVerificationPending = false
    private var updates: Task<Void, Never>?
    private var foregroundObserver: NSObjectProtocol?
    private var expirationTask: Task<Void, Never>?
    private var refreshing: Task<Void, Never>?
    private var purchasing = false
    #if OOS_ELITE_TESTING
    private let testingKey = "oos.elite.tester.plan"
    private let testingExpiryKey = "oos.elite.tester.expiry"
    #else
    private let testingKey = "oos.pro.development.plan"
    #endif
    private var testingPlan: String {
        #if OOS_ELITE_TESTING
        return UserDefaults.standard.string(forKey: testingKey) == "elite" ? "elite" : "free"
        #elseif DEBUG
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
        #if !OOS_ELITE_TESTING
        updates = Task { [weak self] in
            for await result in StoreKit.Transaction.updates {
                guard let self else { return }
                if case .verified(let transaction) = result, Self.productIDs.contains(transaction.productID) {
                    do {
                        try await self.synchronize(result)
                        await transaction.finish()
                    } catch { self.syncFailed = true }
                }
                await self.refresh()
            }
        }
        #endif
        foregroundObserver = NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification,
            object: nil, queue: .main) { [weak self] _ in Task { @MainActor in await self?.refresh() } }
    }
    #if DEBUG || OOS_ELITE_TESTING
    func setTestingPlan(_ plan: String) async throws {
        #if OOS_ELITE_TESTING
        guard ["free", "elite"].contains(plan) else { throw failure("Apple purchases are disconnected in this testing build.") }
        if plan == "elite" {
            guard let invitation = Bundle.main.object(forInfoDictionaryKey: "OOSEliteTestingInvitation") as? String,
                  invitation.count == 64 else { throw failure("This testing build is missing its activation invitation.") }
            _ = try await RiderSharingSession.shared.request(method: "POST", path: "profile")
            let result = try await RiderSharingSession.shared.request(method: "POST", path: "testing-membership", body: ["invitation": invitation])
            guard let profile = result["profile"] as? [String: Any], profile["elite"] as? Bool == true,
                  let expires = profile["eliteUntil"] as? Double, expires > Date().timeIntervalSince1970 * 1000 else {
                throw failure("Elite testing could not activate. Please try again.")
            }
            UserDefaults.standard.set(expires, forKey: testingExpiryKey)
            RiderSharingSession.shared.apply(profile: profile)
        }
        #endif
        UserDefaults.standard.set(plan, forKey: testingKey)
    }
    #endif

    // Neither signed purchase proofs nor the installation capability enter JavaScript.
    private func synchronize(_ result: VerificationResult<StoreKit.Transaction>) async throws {
        guard case .verified(let transaction) = result, Self.productIDs.contains(transaction.productID) else {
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
    private func loadProducts() async throws {
        do {
            let available = try await Product.products(for: Self.productIDs).filter {
                Self.productIDs.contains($0.id) && $0.type == .autoRenewable &&
                $0.subscription?.subscriptionPeriod.unit == .month && $0.subscription?.subscriptionPeriod.value == 1
            }
            guard !available.isEmpty else {
                throw failure("Apple hasn't made Elite available for this account or storefront yet. Please try again later.")
            }
            products = available.sorted { $0.price < $1.price }
            productError = nil
        } catch {
            products = []
            productError = error.localizedDescription
            throw error
        }
    }
    private func performRefresh() async {
        #if OOS_ELITE_TESTING
        let expires = UserDefaults.standard.double(forKey: testingExpiryKey)
        elite = testingPlan == "elite" && expires > Date().timeIntervalSince1970 * 1000
        expiration = elite ? Date(timeIntervalSince1970: expires / 1000) : nil
        products = []; productError = nil
        RiderSharingSession.shared.setMembership(elite)
        #else
        try? await loadProducts()
        var entitled = false
        var failedToVerify = false
        for await result in StoreKit.Transaction.currentEntitlements {
            guard case .verified(let transaction) = result, Self.productIDs.contains(transaction.productID),
                  transaction.revocationDate == nil, !transaction.isUpgraded else { continue }
            if lastSyncedTransaction != transaction.id || Date().timeIntervalSince(lastSync) >= 300 || syncFailed {
                do { try await synchronize(result); await transaction.finish() }
                catch { syncFailed = true; failedToVerify = true }
            }
            entitled = (serverExpiration ?? .distantPast) > Date()
        }
        elite = entitled
        expiration = entitled ? serverExpiration : nil
        appearanceVerificationPending = failedToVerify && !entitled
        #if DEBUG
        if testingPlan != "store" {
            elite = testingPlan == "elite"
            expiration = nil
            appearanceVerificationPending = false
        }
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
        #endif
    }
    var payload: [String: Any] {
        var value: [String: Any] = ["ready": true, "pro": elite, "elite": elite, "development": false,
            "testingPlan": testingPlan, "productAvailable": !products.isEmpty && testingPlan == "store",
            "products": products.map { ["productId": $0.id, "displayPrice": $0.displayPrice, "price": NSDecimalNumber(decimal: $0.price).doubleValue] as [String: Any] },
            "productError": productError as Any? ?? NSNull(),
            "trialEligible": false, "displayPrice": products.first(where: { $0.id == Self.productID })?.displayPrice as Any? ?? NSNull(),
            "expiresAt": expiration.map { $0.timeIntervalSince1970 * 1000 } as Any? ?? NSNull()]
        if appearanceVerificationPending { value["appearanceVerificationPending"] = true }
        #if OOS_ELITE_TESTING
        value["development"] = true
        value["storeDisconnected"] = true
        #elseif DEBUG
        value["development"] = testingPlan != "store"
        #endif
        return value
    }
    func restore() async throws {
        #if OOS_ELITE_TESTING
        throw failure("Use Activate Elite Testing. Apple purchases are disconnected.")
        #else
        try await AppStore.sync()
        #if DEBUG
        UserDefaults.standard.set("store", forKey: testingKey)
        #endif
        lastSync = .distantPast
        await refresh()
        if syncFailed { throw failure("Apple restored your purchase, but Elite activation could not finish. Please try again.") }
        #endif
    }
    func purchase(productID: String) async throws -> [String: Any] {
        guard !purchasing else { throw failure("A purchase is already in progress.") }
        guard testingPlan == "store" else { throw failure("Choose StoreKit testing to test an Apple purchase.") }
        purchasing = true
        defer { purchasing = false }
        guard Self.productIDs.contains(productID) else { throw failure("This monthly amount is unavailable.") }
        try await loadProducts()
        guard let product = products.first(where: { $0.id == productID }) else {
            throw failure("This monthly amount is unavailable from the App Store. Please choose another amount.")
        }
        let response = try await RiderSharingSession.shared.request(method: "POST", path: "profile")
        guard let profile = response["profile"] as? [String: Any], let id = profile["id"] as? String,
              let accountToken = UUID(uuidString: id) else { throw failure("Elite could not prepare your purchase. Please try again.") }
        switch try await product.purchase(options: [.appAccountToken(accountToken)]) {
        case .success(let result):
            guard case .verified(let transaction) = result, transaction.productID == productID else {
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
