import UIKit
import CoreLocation
import CoreMotion
@preconcurrency import Capacitor

@objc(OOSRideRecorderPlugin)
public class RideRecorderPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OOSRideRecorderPlugin"
    public let jsName = "OOSRideRecorder"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "history", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ride", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gForceStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "leanStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "configureMotion", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "calibrateMotion", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resetMotionPeaks", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resetGForcePeaks", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "delete", returnType: CAPPluginReturnPromise)
    ]

    @objc func status(_ call: CAPPluginCall) {
        Task { @MainActor in
            do { call.resolve(try RideRecordingSession.shared.status()) }
            catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func history(_ call: CAPPluginCall) {
        Task { @MainActor in
            do { call.resolve(try RideRecordingSession.shared.history()) }
            catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func ride(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("Missing ride identifier."); return }
        Task { @MainActor in
            do {
                let ride = try RideRecordingSession.shared.savedRide(id: id)
                // The selected ride is an immutable value snapshot. Build and serialize
                // its potentially large route away from the UI thread.
                DispatchQueue.global(qos: .userInitiated).async {
                    call.resolve(["ride": ride.payload])
                }
            } catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func gForceStatus(_ call: CAPPluginCall) {
        Task { @MainActor in
            call.resolve(RideRecordingSession.shared.gForceStatus())
        }
    }
    @objc func start(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                try RideRecordingSession.shared.start(consent: call.getBool("consent") ?? false,
                    recordAngles: call.getBool("recordAngles") ?? false)
                call.resolve(try RideRecordingSession.shared.status())
            } catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func leanStatus(_ call: CAPPluginCall) {
        Task { @MainActor in
            call.resolve(RideRecordingSession.shared.leanStatus())
        }
    }
    @objc func finish(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("Missing ride identifier."); return }
        Task { @MainActor in
            do { call.resolve(["ride": try RideRecordingSession.shared.finish(id: id).summaryPayload]) }
            catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func delete(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("Missing ride identifier."); return }
        Task { @MainActor in
            do {
                try RideRecordingSession.shared.delete(id: id)
                call.resolve(try RideRecordingSession.shared.status())
            } catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func configureMotion(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                try RideRecordingSession.shared.configureMotion(enabled: call.getBool("enabled") ?? false)
                call.resolve(RideRecordingSession.shared.motionStatus())
            } catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func resetMotionPeaks(_ call: CAPPluginCall) {
        guard let rideId = call.getString("rideId") else { call.reject("Missing ride identifier."); return }
        Task { @MainActor in
            do {
                try RideRecordingSession.shared.resetMotionPeaks(rideId: rideId)
                call.resolve(try RideRecordingSession.shared.status())
            } catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func resetGForcePeaks(_ call: CAPPluginCall) {
        guard let rideId = call.getString("rideId") else { call.reject("Missing ride identifier."); return }
        Task { @MainActor in
            do {
                try RideRecordingSession.shared.resetGForcePeaks(rideId: rideId)
                call.resolve(try RideRecordingSession.shared.status())
            } catch { call.reject(error.localizedDescription) }
        }
    }
    @objc func calibrateMotion(_ call: CAPPluginCall) {
        guard let rideId = call.getString("rideId") else { call.reject("Missing ride identifier."); return }
        Task { @MainActor in
            do {
                guard let orientation = (self.bridge?.viewController as? OOSBridgeViewController)?.rideCalibrationOrientation else {
                    throw RideCalibrationError.notReady
                }
                try RideRecordingSession.shared.calibrateMotion(rideId: rideId, orientation: orientation)
                call.resolve(RideRecordingSession.shared.motionStatus())
            } catch RideCalibrationError.notReady {
                call.reject("Waiting for the bike to stabilize.", "CALIBRATION_NOT_READY")
            } catch { call.reject(error.localizedDescription) }
        }
    }
}

private enum RideCalibrationError: Error {
    case notReady
}

@MainActor
final class RideRecordingSession: NSObject, @preconcurrency CLLocationManagerDelegate {
    static let shared = RideRecordingSession()
    private var manager: CLLocationManager { SharedLocationService.shared.manager }
    private let store = RideHistoryStore(url: FileManager.default.urls(for: .applicationSupportDirectory,
        in: .userDomainMask).first!.appendingPathComponent("OOSRides/history.json"))
    private var core: RideRecorderCore?
    private var message = ""
    private var foregroundObserver: NSObjectProtocol?
    private var backgroundObserver: NSObjectProtocol?
    private var lastFixAt: Double?
    private let motionManager = CMMotionManager()
    private var motionTracker = RideMotionTracker()
    private var motionEnabled = false
    private var anglesCalibrated = false
    private var liveGForce: RideGForceReading?
    private var motionMessage = ""
    private var motionReadError: String?
    private var calibrationWindow = RideCalibrationWindow()
    private var lastMotionSaveAt = 0.0
    private var now: Double { Date().timeIntervalSince1970 * 1000 }

    override init() {
        super.init()
        foregroundObserver = NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification,
            object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.core?.archive.active != nil else { return }
                self.updateLocationService()
                self.updateMotionService()
            }
        }
        backgroundObserver = NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification,
            object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                self.pauseMotion()
                if let core = self.core, core.archive.active != nil {
                    do { try self.commit(core) }
                    catch { self.motionMessage = "Motion progress could not be saved. Please free up storage." }
                }
            }
        }
    }

    private func load() throws {
        guard core == nil else { return }
        let archive = try store.read()
        var restored = RideRecorderCore(archive: archive)
        if restored.archive.active != nil {
            restored.recoverInterruptedRide()
        }
        if restored.archive != archive {
            try store.write(restored.archive)
        }
        core = restored
    }

    // Commit to disk before publishing success, including End Ride and Delete.
    private func commit(_ next: RideRecorderCore) throws {
        try store.write(next.archive)
        core = next
    }

    func status() throws -> [String: Any] {
        try load()
        guard let core else { throw RideRecordingError.invalidArchive }
        var result = core.archive.statusPayload
        var active = core.archive.active?.summaryPayload
        if let ride = core.archive.active {
            active?["durationSeconds"] = max(0, (now - ride.startedAt) / 1000)
        }
        let recentFix = lastFixAt.map { now - $0 <= 15_000 } ?? false
        result["active"] = active.map { $0 as Any } ?? NSNull()
        result["message"] = message
        result["receivingLocation"] = core.archive.active != nil && recentFix
        result["motion"] = motionStatus()
        return result
    }

    func history() throws -> [String: Any] {
        try load()
        guard let core else { throw RideRecordingError.invalidArchive }
        return ["supported": true, "rides": core.archive.rides.map(\.summaryPayload)]
    }

    func savedRide(id: String) throws -> RecordedRide {
        try load()
        guard let ride = core?.archive.rides.first(where: { $0.id == id }) else {
            throw RideRecordingError.noRide
        }
        return ride
    }

    func start(consent: Bool, recordAngles: Bool = false) throws {
        try load()
        guard UIApplication.shared.applicationState == .active else {
            throw failure("Open OOS to start recording a ride.")
        }
        if core?.archive.active != nil { try configureMotion(enabled: recordAngles); return }
        guard CLLocationManager.locationServicesEnabled(),
              manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways else {
            throw failure("Allow location access for OOS in Settings to record a ride.")
        }
        guard manager.accuracyAuthorization == .fullAccuracy else {
            throw failure("Turn on Precise Location for OOS in Settings to record speed and distance.")
        }
        var next = core!
        try next.start(now: now, consent: consent)
        try commit(next)
        message = ""
        lastFixAt = nil
        calibrationWindow.reset()
        motionTracker = RideMotionTracker()
        anglesCalibrated = false
        liveGForce = nil
        try configureMotion(enabled: recordAngles)
        updateLocationService()
        #if DEBUG || OOS_ELITE
        if let ride = next.archive.active { RiderSharingSession.shared.beginRide(ride.id) }
        #endif
    }

    func finish(id: String) throws -> RecordedRide {
        try load()
        var next = core!
        let ride = try next.finish(id: id, now: now)
        try commit(next)
        motionEnabled = false
        pauseMotion()
        motionTracker = RideMotionTracker()
        anglesCalibrated = false
        stopLocationService()
        #if DEBUG || OOS_ELITE
        RiderSharingSession.shared.endRide()
        #endif
        message = ""
        lastFixAt = nil
        return ride
    }

    func delete(id: String) throws {
        try load()
        var next = core!
        try next.delete(id: id)
        try commit(next)
    }

    func motionStatus() -> [String: Any] {
        ["supported": motionManager.isDeviceMotionAvailable, "enabled": motionEnabled,
         "calibrated": motionTracker.calibrated && anglesCalibrated,
         "gForceCalibrated": motionTracker.calibrated, "message": motionMessage]
    }

    func gForceStatus() -> [String: Any] {
        let fresh = liveGForce.flatMap { reading -> RideGForceReading? in
            guard motionManager.isDeviceMotionActive,
                  UIApplication.shared.applicationState == .active,
                  ProcessInfo.processInfo.systemUptime - reading.timestamp < 0.3 else { return nil }
            return reading
        }
        return ["supported": motionManager.isDeviceMotionAvailable,
                "calibrated": motionTracker.calibrated, "receiving": fresh != nil,
                "reading": fresh.map { $0.payload as Any } ?? NSNull(),
                "peaks": core?.archive.active?.gForce.map { $0.payload as Any } ?? NSNull(),
                "message": motionMessage]
    }

    func leanStatus() -> [String: Any] {
        let fresh = motionTracker.leanReading.flatMap { reading -> RideLeanReading? in
            guard core?.archive.active != nil, motionManager.isDeviceMotionActive,
                  UIApplication.shared.applicationState == .active,
                  ProcessInfo.processInfo.systemUptime - reading.timestamp < 0.3 else { return nil }
            return reading
        }
        return ["supported": motionManager.isDeviceMotionAvailable,
                "calibrated": motionTracker.calibrated, "receiving": fresh != nil,
                "reading": fresh.map { $0.payload as Any } ?? NSNull(),
                "peaks": core?.archive.active?.motion.map { $0.payload as Any } ?? NSNull(),
                "recordingPeaks": motionEnabled && anglesCalibrated, "message": motionMessage]
    }

    func configureMotion(enabled: Bool) throws {
        try load()
        if !enabled {
            // Turning off angles leaves the shared G-force stream and mount
            // calibration running. Already recorded angle peaks are retained.
            if let core, core.archive.active != nil { try commit(core) }
            anglesCalibrated = false
            motionTracker.resetSamples()
        }
        motionEnabled = enabled
        updateMotionService()
    }

    func calibrateMotion(rideId: String, orientation: RideMountOrientation) throws {
        guard core?.archive.active != nil else { throw failure("Start a ride before calibrating.") }
        guard core?.archive.active?.id == rideId else { throw RideRecordingError.wrongRide }
        guard motionManager.isDeviceMotionAvailable else { throw failure("Motion sensors are unavailable on this device.") }
        guard UIApplication.shared.applicationState == .active else { throw failure("Open Ride mode to calibrate.") }
        if let motionReadError { throw failure(motionReadError) }
        guard let gravity = calibrationWindow.gravity(at: ProcessInfo.processInfo.systemUptime) else {
            throw RideCalibrationError.notReady
        }
        var tracker = motionTracker
        guard tracker.calibrate(gravity: gravity, orientation: orientation) else {
            throw RideCalibrationError.notReady
        }
        var next = core!
        try next.calibrateMotion(now: now, recordAngles: motionEnabled)
        try commit(next)
        motionTracker = tracker
        anglesCalibrated = motionEnabled
        liveGForce = nil
        motionMessage = ""
        lastMotionSaveAt = now
    }

    func resetMotionPeaks(rideId: String) throws {
        try load()
        var next = core!
        try next.resetMotionPeaks(id: rideId)
        try commit(next)
        // Discard pre-reset candidates without changing the calibration or pitch branch.
        motionTracker.resetSamples(preservingOrientation: true)
        lastMotionSaveAt = now
    }

    func resetGForcePeaks(rideId: String) throws {
        try load()
        var next = core!
        try next.resetGForcePeaks(id: rideId)
        try commit(next)
        // Keep the mount calibration, angle tracking and live dot uninterrupted.
        lastMotionSaveAt = now
    }

    private func updateMotionService() {
        guard core?.archive.active != nil, UIApplication.shared.applicationState == .active else { return }
        guard motionManager.isDeviceMotionAvailable else {
            motionMessage = "Motion sensors are unavailable on this device."
            return
        }
        guard !motionManager.isDeviceMotionActive else { return }
        motionReadError = nil
        motionManager.deviceMotionUpdateInterval = 1.0 / 25.0
        motionManager.startDeviceMotionUpdates(using: .xArbitraryZVertical, to: .main) { [weak self] motion, error in
            MainActor.assumeIsolated {
                guard let self, self.motionManager.isDeviceMotionActive,
                      UIApplication.shared.applicationState == .active, self.core?.archive.active != nil else { return }
                guard let motion, error == nil else {
                    self.motionMessage = "Motion readings are unavailable. Check Motion & Fitness access for OOS in Settings."
                    self.motionReadError = self.motionMessage
                    self.calibrationWindow.reset()
                    self.liveGForce = nil
                    self.core?.resetGForceCandidates()
                    self.motionTracker.resetSamples()
                    return
                }
                self.motionReadError = nil
                let rotation = RideMotionVector(x: motion.rotationRate.x, y: motion.rotationRate.y, z: motion.rotationRate.z)
                let acceleration = RideMotionVector(x: motion.userAcceleration.x, y: motion.userAcceleration.y, z: motion.userAcceleration.z)
                self.calibrationWindow.accept(gravity: RideMotionVector(x: motion.gravity.x,
                    y: motion.gravity.y, z: motion.gravity.z), acceleration: acceleration,
                    rotationRate: rotation, timestamp: motion.timestamp)
                self.liveGForce = self.motionTracker.gForce(acceleration: acceleration,
                    gravity: RideMotionVector(x: motion.gravity.x, y: motion.gravity.y, z: motion.gravity.z),
                    timestamp: motion.timestamp)
                if let reading = self.liveGForce { self.core?.acceptGForce(reading) }
                else { self.core?.resetGForceCandidates() }
                // Maintain live lean even when saving angle peaks is turned off.
                if let angles = self.motionTracker.accept(gravity: RideMotionVector(x: motion.gravity.x,
                    y: motion.gravity.y, z: motion.gravity.z), timestamp: motion.timestamp, rotationRate: rotation),
                   self.motionEnabled && self.anglesCalibrated {
                    self.core?.acceptMotion(angles)
                }
                if self.now - self.lastMotionSaveAt >= 2000, let core = self.core {
                    do { try self.commit(core); self.lastMotionSaveAt = self.now; self.motionMessage = "" }
                    catch { self.motionMessage = "Motion progress could not be saved. Please free up storage." }
                }
            }
        }
    }

    private func pauseMotion() {
        motionManager.stopDeviceMotionUpdates()
        liveGForce = nil
        core?.resetGForceCandidates()
        calibrationWindow.reset()
        motionTracker.resetSamples()
    }

    private func updateLocationService() {
        guard core?.archive.active != nil else { return }
        guard CLLocationManager.locationServicesEnabled(),
              manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways,
              manager.accuracyAuthorization == .fullAccuracy else {
            noteGap("Ride recording needs Precise Location. Allow it in Settings, or end the ride to save what was recorded.")
            stopLocationService()
            return
        }
        SharedLocationService.shared.subscribe("ride-recording", background: true,
            locations: { [weak self] fixes in
                self?.locationManager(SharedLocationService.shared.manager, didUpdateLocations: fixes)
            }, error: { [weak self] error in
                self?.locationManager(SharedLocationService.shared.manager, didFailWithError: error)
            }, authorization: { [weak self] in self?.updateLocationService() })
    }

    private func stopLocationService() {
        SharedLocationService.shared.unsubscribe("ride-recording")
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { updateLocationService() }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard var next = core, next.archive.active != nil else { return }
        let timestamp = now
        for location in locations.sorted(by: { $0.timestamp < $1.timestamp }) {
            next.accept(RideLocationSample(timestamp: location.timestamp.timeIntervalSince1970 * 1000,
                latitude: location.coordinate.latitude, longitude: location.coordinate.longitude,
                accuracy: location.horizontalAccuracy, speed: location.speed, speedAccuracy: location.speedAccuracy), now: timestamp)
        }
        do {
            try commit(next)
            if let ride = next.archive.active, ride.sampleCount > 0 {
                lastFixAt = ride.updatedAt
            }
            if let fix = locations.last, let ride = next.archive.active {
                #if DEBUG || OOS_ELITE
                RiderSharingSession.shared.capture(fix, distanceMeters: ride.distanceMeters,
                    durationSeconds: max(0, (timestamp - ride.startedAt) / 1000))
                #endif
            }
            message = ""
        } catch {
            core?.markGap()
            message = "Ride progress could not be saved. Free up storage and try again. Keep the app open until it can save."
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard core?.archive.active != nil else { return }
        noteGap("GPS is unavailable. Recording will resume when a reliable location is available.")
    }

    private func noteGap(_ text: String) {
        guard var next = core else { return }
        next.markGap()
        do { try commit(next); message = text }
        catch { core?.markGap(); message = "Ride progress could not be saved. Free up storage and try again." }
        lastFixAt = nil
    }

    private func failure(_ text: String) -> NSError {
        NSError(domain: "OOSRideRecorder", code: 1, userInfo: [NSLocalizedDescriptionKey: text])
    }
}
