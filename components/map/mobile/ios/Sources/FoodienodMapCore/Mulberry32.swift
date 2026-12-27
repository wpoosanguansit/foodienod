import Foundation

/// Deterministic `mulberry32` PRNG from the shared map contract.
public struct Mulberry32 {
    private var state: UInt32

    public init(seed: UInt32) {
        self.state = seed
    }

    public init(seed: Int) {
        self.state = UInt32(truncatingIfNeeded: seed)
    }

    /// Returns the next value in `[0, 1)`.
    public mutating func next() -> Double {
        state = state &+ 0x6D2B79F5
        var t = state
        t = (t ^ (t >> 15)) &* (t | 1)
        t = t ^ (t &+ ((t ^ (t >> 7)) &* (t | 61)))
        return Double(t ^ (t >> 14)) / 4294967296.0
    }
}
