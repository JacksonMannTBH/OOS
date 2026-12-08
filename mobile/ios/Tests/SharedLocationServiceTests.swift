import Foundation

// OS test doubles only. The runner compiles the real SharedLocationService class
// unchanged against these types, so start/stop and callback routing are exercised.
enum CLAuthorizationStatus { case notDetermined, denied, restricted, authorizedWhenInUse, authorizedAlways }
enum CLActivityType { case automotiveNavigation }
let kCLLocationAccuracyBest = 1.0
let kCLDistanceFilterNone = -1.0
struct CLError: Error {
    enum Code { case denied }
    let code: Code
    init(_ code: Code) { self.code = code }
}
struct CLLocation {
    struct Coordinate { let latitude: Double; let longitude: Double }
    let coordinate = Coordinate(latitude: 47, longitude: -122)
    let horizontalAccuracy = 5.0
    let timestamp: Date
}
protocol CLLocationManagerDelegate: AnyObject {
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager)
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation])
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error)
}
final class CLLocationManager {
    weak var delegate: CLLocationManagerDelegate?
    var authorizationStatus = CLAuthorizationStatus.authorizedWhenInUse
    var desiredAccuracy = 0.0
    var distanceFilter = 0.0
    var activityType = CLActivityType.automotiveNavigation
    var pausesLocationUpdatesAutomatically = true
    var showsBackgroundLocationIndicator = false
    var allowsBackgroundLocationUpdates = false
    var running = false
    var starts = 0
    var permissionRequests = 0
    func startUpdatingLocation() { running = true; starts += 1 }
    func stopUpdatingLocation() { running = false }
    func requestWhenInUseAuthorization() { permissionRequests += 1 }
}
final class CLBackgroundActivitySession {
    static var activeCount = 0
    private var valid = true
    init() { Self.activeCount += 1 }
    func invalidate() {
        if valid { Self.activeCount -= 1; valid = false }
    }
}
final class UIApplication {
    enum State { case active, inactive, background }
    static let shared = UIApplication()
    static let didBecomeActiveNotification = Notification.Name("test.active")
    static let didEnterBackgroundNotification = Notification.Name("test.background")
    var applicationState = State.active
}

@main
enum SharedLocationServiceTests {
    @MainActor static func main() async throws {
        func subscribe(_ service: SharedLocationService, _ id: String, _ background: Bool) {
            service.subscribe(id, background: background, locations: { _ in }, error: { _ in })
        }
        func assertStopped(_ service: SharedLocationService) {
            precondition(!service.manager.running, "GPS must stop without an eligible owner")
            precondition(!service.manager.allowsBackgroundLocationUpdates, "Background permission must be released")
            precondition(CLBackgroundActivitySession.activeCount == 0, "Background lease must be invalidated")
        }
        func transition(_ state: UIApplication.State) async throws {
            UIApplication.shared.applicationState = state
            NotificationCenter.default.post(name: state == .active ? UIApplication.didBecomeActiveNotification : UIApplication.didEnterBackgroundNotification, object: nil)
            // Notification handlers enqueue work on MainActor; let that work run.
            try await Task.sleep(nanoseconds: 10_000_000)
        }

        var combinations = 0
        for foreground in [false, true] {
            for map in [false, true] {
                for ride in [false, true] {
                    for live in [false, true] {
                        UIApplication.shared.applicationState = foreground ? .active : .background
                        let service = SharedLocationService()
                        if map { subscribe(service, "ui:map", false) }
                        if ride { subscribe(service, "ride-recording", true) }
                        if live { subscribe(service, "live-tracking", true) }
                        precondition(service.manager.running == (ride || live || (foreground && map)))
                        precondition(service.manager.allowsBackgroundLocationUpdates == (ride || live))
                        precondition(CLBackgroundActivitySession.activeCount == (ride || live ? 1 : 0))
                        precondition(service.manager.starts <= 1, "Multiple clients must share one GPS stream")
                        for id in ["ui:map", "ride-recording", "live-tracking"] { service.unsubscribe(id) }
                        assertStopped(service)
                        combinations += 1
                    }
                }
            }
        }
        print("PASS \(combinations) foreground/map/ride/Live Tracking combinations; off/off never enables background GPS")

        UIApplication.shared.applicationState = .background
        for order in [["ride-recording", "live-tracking"], ["live-tracking", "ride-recording"]] {
            let service = SharedLocationService()
            subscribe(service, "ui:map", false)
            for id in order { subscribe(service, id, true); subscribe(service, id, true) }
            precondition(service.manager.starts == 1, "Repeated registration cannot create extra GPS owners")
            service.unsubscribe(order[0])
            precondition(service.manager.running && service.manager.allowsBackgroundLocationUpdates)
            service.unsubscribe(order[1])
            assertStopped(service)
            service.unsubscribe(order[1])
            assertStopped(service)
            service.unsubscribe("ui:map")
        }
        print("PASS both stopping orders and repeated start/stop; a remaining map cannot keep background GPS alive")

        UIApplication.shared.applicationState = .active
        let map = SharedLocationService()
        subscribe(map, "ui:map", false)
        precondition(map.manager.running)
        try await transition(.background)
        assertStopped(map)
        try await transition(.active)
        precondition(map.manager.running && !map.manager.allowsBackgroundLocationUpdates)
        map.unsubscribe("ui:map")
        try await transition(.background)
        try await transition(.active)
        assertStopped(map)
        print("PASS background/foreground notifications stop and resume only an existing foreground map watch")

        for status in [CLAuthorizationStatus.denied, .restricted] {
            let service = SharedLocationService()
            subscribe(service, "ride-recording", true)
            service.manager.authorizationStatus = status
            service.locationManagerDidChangeAuthorization(service.manager)
            assertStopped(service)
            service.unsubscribe("ride-recording")
            service.manager.authorizationStatus = .authorizedWhenInUse
            service.locationManagerDidChangeAuthorization(service.manager)
            assertStopped(service)
        }
        let permission = SharedLocationService()
        UIApplication.shared.applicationState = .background
        permission.manager.authorizationStatus = .notDetermined
        subscribe(permission, "ui:map", false)
        precondition(permission.manager.permissionRequests == 0)
        assertStopped(permission)
        permission.unsubscribe("ui:map")
        print("PASS permission denial stops GPS; restoring permission without owners cannot restart it")

        let callbacks = SharedLocationService()
        var mapFixes = 0
        var rideFixes = 0
        callbacks.subscribe("ui:map", background: false, locations: { mapFixes += $0.count }, error: { _ in })
        callbacks.subscribe("ride-recording", background: true, locations: { rideFixes += $0.count }, error: { _ in })
        let now = Date()
        callbacks.locationManager(callbacks.manager, didUpdateLocations: [.init(timestamp: now)])
        precondition(mapFixes == 0 && rideFixes == 1, "Hidden maps must not receive the ride's background fixes")
        callbacks.unsubscribe("ride-recording")
        callbacks.locationManager(callbacks.manager, didUpdateLocations: [.init(timestamp: now.addingTimeInterval(0.001))])
        precondition(mapFixes == 0 && rideFixes == 1, "Late GPS callbacks must not reach stopped/background UI clients")
        callbacks.unsubscribe("ui:map")
        assertStopped(callbacks)
        print("PASS background fixes reach only active background owners; late callbacks do not reach stopped clients")
    }
}
