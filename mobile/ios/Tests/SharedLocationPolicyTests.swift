import Foundation

@main
enum SharedLocationPolicyTests {
    static func main() {
        var demand = SharedLocationDemand()
        demand.subscribe("map", background: false)
        precondition(demand.needsUpdates(foreground: true))
        precondition(!demand.needsUpdates(foreground: false))
        demand.subscribe("ride", background: true)
        demand.subscribe("live", background: true)
        demand.unsubscribe("map")
        precondition(demand.needsUpdates(foreground: false))
        demand.unsubscribe("ride")
        precondition(demand.needsBackground)
        demand.unsubscribe("live")
        precondition(!demand.needsUpdates(foreground: true))
        demand.subscribe("map", background: false)
        precondition(demand.needsUpdates(foreground: true) && !demand.needsBackground)
        let now = Date()
        func accepts(age: Double = 0, accuracy: Double = 10, previous: Date? = nil) -> Bool {
            SharedLocationPolicy.accepts(latitude: 47, longitude: -122, accuracy: accuracy,
                timestamp: now.addingTimeInterval(-age), now: now, previous: previous)
        }
        precondition(accepts())
        precondition(!accepts(age: 31))
        precondition(!accepts(age: -6))
        precondition(!accepts(accuracy: -1))
        precondition(!accepts(accuracy: 101))
        precondition(!accepts(accuracy: .nan))
        precondition(!accepts(previous: now))
        precondition(!accepts(age: 2, previous: now.addingTimeInterval(-1)))
        precondition(accepts(previous: now.addingTimeInterval(-1)))
        // A valid but less precise live reading must still reach other riders.
        precondition(SharedLocationPolicy.sharedSpeed(speed: 12, accuracy: 4) == 12)
        precondition(SharedLocationPolicy.sharedSpeed(speed: 0, accuracy: 0) == 0)
        precondition(SharedLocationPolicy.sharedSpeed(speed: 150, accuracy: 1) == 150)
        for speed in [-1.0, 151, .nan, .infinity] {
            precondition(SharedLocationPolicy.sharedSpeed(speed: speed, accuracy: 1) == nil)
        }
        for accuracy in [-1.0, .nan, .infinity] {
            precondition(SharedLocationPolicy.sharedSpeed(speed: 12, accuracy: accuracy) == nil)
        }
        print("PASS shared location ownership, demand, freshness, sample ordering, and valid live speed sharing")
    }
}
