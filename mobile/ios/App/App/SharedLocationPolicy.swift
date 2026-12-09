import Foundation

struct SharedLocationDemand {
    private var clients: [String: Bool] = [:]
    mutating func subscribe(_ id: String, background: Bool) { clients[id] = background }
    mutating func unsubscribe(_ id: String) { clients.removeValue(forKey: id) }
    var needsBackground: Bool { clients.values.contains(true) }
    func needsUpdates(foreground: Bool) -> Bool { needsBackground || (foreground && !clients.isEmpty) }
}

enum SharedLocationPolicy {
    // Live sharing is informational. The stricter 3 m/s accuracy cutoff used
    // for recorded peak speeds must not hide otherwise valid current speeds.
    // Core Location reports invalid speed accuracy as a negative value.
    static func sharedSpeed(speed: Double, accuracy: Double) -> Double? {
        guard speed.isFinite, speed >= 0, speed <= 150,
              accuracy.isFinite, accuracy >= 0 else { return nil }
        return speed
    }

    static func accepts(latitude: Double, longitude: Double, accuracy: Double,
                        timestamp: Date, now: Date, previous: Date?) -> Bool {
        latitude.isFinite && longitude.isFinite && abs(latitude) <= 90 && abs(longitude) <= 180 &&
        accuracy.isFinite && accuracy >= 0 && accuracy <= 100 &&
        timestamp.timeIntervalSince1970.isFinite &&
        now.timeIntervalSince(timestamp) <= 30 && timestamp.timeIntervalSince(now) <= 5 &&
        (previous == nil || timestamp > previous!)
    }
}
