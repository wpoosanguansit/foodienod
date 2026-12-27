import Foundation
import Bow

/// Speed band used for car colors.
public enum SpeedBand: String, Equatable {
    case fast
    case medium
    case slow

    public static func band(for speedMps: Double, contract: MapContract) -> SpeedBand {
        if speedMps >= contract.rendering.fastThresholdMps { return .fast }
        if speedMps >= contract.rendering.slowThresholdMps { return .medium }
        return .slow
    }

    public func color(in contract: MapContract) -> String {
        switch self {
        case .fast: return contract.colors.fast
        case .medium: return contract.colors.medium
        case .slow: return contract.colors.slow
        }
    }
}

/// Full state of one car.
public struct CarState: Equatable {
    public let id: String
    public var roadIndex: Int
    /// `+1` or `-1` along the road polyline.
    public var direction: Int
    public var distanceM: Double
    public var speedMps: Double
    public var longitude: Double
    public var latitude: Double
    public var headingDegrees: Double
    public var speedBand: SpeedBand
}

/// Deterministic 1,000-car simulation shared with the web and Android maps.
public final class CarSimulation {
    public let contract: MapContract
    public let network: RoadNetwork
    public private(set) var cars: [CarState]
    public private(set) var tickCount: Int = 0
    private var rng: Mulberry32

    public var carCount: Int { cars.count }

    public init(contract: MapContract, network: RoadNetwork) {
        self.contract = contract
        self.network = network
        self.rng = Mulberry32(seed: contract.simulation.seed)

        let count = max(0, contract.simulation.carCount)
        let speedMin = contract.simulation.speedMinMps
        let speedMax = contract.simulation.speedMaxMps
        let laneOffset = contract.simulation.laneOffsetDegrees

        var built: [CarState] = []
        built.reserveCapacity(count)

        for index in 0..<count {
            let id = String(format: "car-%04d", index + 1)
            let roadIndex = Self.pickRoadIndex(network: network, rng: &rng)
            let direction = rng.next() < 0.5 ? -1 : 1
            let roadLength = network.roads[roadIndex].lengthMeters
            let distance = rng.next() * roadLength
            let speed = speedMin + rng.next() * (speedMax - speedMin)

            var car = CarState(
                id: id,
                roadIndex: roadIndex,
                direction: direction,
                distanceM: distance,
                speedMps: speed,
                longitude: 0,
                latitude: 0,
                headingDegrees: 0,
                speedBand: .slow
            )
            built.append(car)
        }

        self.cars = built
        enforceMinGap()
        for index in cars.indices {
            Self.place(&cars[index], index: index, network: network, contract: contract, laneOffsetDegrees: laneOffset)
        }
    }

    /// Advance every car by one simulation step.
    ///
    /// `dtFactor` is clamped to `[0, 1]`, so a slow frame never moves a car by
    /// more than one tick of distance.
    public func tick(speedScale: Double, dtFactor: Double = 1.0) {
        guard !cars.isEmpty else { return }
        let scale = max(0, speedScale)
        let clampedFactor = min(max(dtFactor, 0), 1)
        let tickSeconds = 1.0 / Double(max(contract.simulation.tickHz, 1))
        let dt = tickSeconds * scale * clampedFactor
        let speedMin = contract.simulation.speedMinMps
        let speedMax = contract.simulation.speedMaxMps
        let laneOffset = contract.simulation.laneOffsetDegrees

        var previous = cars.map { $0.distanceM }
        for index in cars.indices {
            var car = cars[index]
            car.distanceM += Double(car.direction) * car.speedMps * dt

            let roadLength = network.roads[car.roadIndex].lengthMeters
            if car.distanceM < 0 || car.distanceM > roadLength {
                // Respawn on a new length-weighted road at the matching end,
                // keep the direction, and pick a new speed.
                let newRoadIndex = Self.pickRoadIndex(network: network, rng: &rng)
                let newLength = network.roads[newRoadIndex].lengthMeters
                car.roadIndex = newRoadIndex
                car.distanceM = car.direction == 1 ? 0 : newLength
                car.speedMps = speedMin + rng.next() * (speedMax - speedMin)
                previous[index] = Double.nan
            }
            cars[index] = car
        }
        enforceMinGap(previous: previous)
        for index in cars.indices {
            Self.place(&cars[index], index: index, network: network, contract: contract, laneOffsetDegrees: laneOffset)
        }
        tickCount += 1
    }

    /// Keep a minimum gap between cars on the same road and direction, so cars
    /// never overlap. A trailing car waits behind the car ahead. Opposite
    /// directions use separate lanes.
    private func enforceMinGap(previous: [Double]? = nil) {
        let minGap = contract.simulation.minGapMeters
        guard minGap > 0 else { return }
        var groups: [Int: [Int]] = [:]
        for index in cars.indices {
            let key = cars[index].roadIndex * 2 + (cars[index].direction > 0 ? 1 : 0)
            groups[key, default: []].append(index)
        }
        for (_, indices) in groups where indices.count > 1 {
            let sorted = indices.sorted { a, b in
                if cars[a].distanceM != cars[b].distanceM { return cars[a].distanceM < cars[b].distanceM }
                return a < b
            }
            let roadLength = network.roads[cars[sorted[0]].roadIndex].lengthMeters
            if cars[sorted[0]].direction > 0 {
                var limit = Double.greatestFiniteMagnitude
                for index in sorted.reversed() {
                    let prev: Double
                    if let previous = previous, !previous[index].isNaN {
                        prev = previous[index]
                    } else {
                        prev = 0
                    }
                    if cars[index].distanceM > limit - minGap {
                        cars[index].distanceM = max(prev, limit - minGap)
                    }
                    limit = cars[index].distanceM
                }
            } else {
                var limit = -Double.greatestFiniteMagnitude
                for index in sorted {
                    let prev: Double
                    if let previous = previous, !previous[index].isNaN {
                        prev = previous[index]
                    } else {
                        prev = roadLength
                    }
                    if cars[index].distanceM < limit + minGap {
                        cars[index].distanceM = min(prev, limit + minGap)
                    }
                    limit = cars[index].distanceM
                }
            }
        }
    }

    /// Finds the car closest to a map point within `maxDistanceDegrees`.
    public func nearestCar(
        toLongitude longitude: Double,
        latitude: Double,
        maxDistanceDegrees: Double = 0.002
    ) -> Option<Int> {
        var bestIndex: Int?
        var bestDistance = Double.greatestFiniteMagnitude
        let cosLat = cos(latitude * Double.pi / 180.0)
        let maxDistance = max(0, maxDistanceDegrees)

        for (index, car) in cars.enumerated() {
            let dx = (car.longitude - longitude) * cosLat
            let dy = car.latitude - latitude
            let distanceSquared = dx * dx + dy * dy
            if distanceSquared <= maxDistance * maxDistance && distanceSquared < bestDistance {
                bestDistance = distanceSquared
                bestIndex = index
            }
        }

        if let bestIndex = bestIndex {
            return Option<Int>.some(bestIndex)
        }
        return Option<Int>.none()
    }

    /// Returns the index of a car id, or `Option.none()` when unknown.
    public func carIndex(forID id: String) -> Option<Int> {
        for (index, car) in cars.enumerated() where car.id == id {
            return Option<Int>.some(index)
        }
        return Option<Int>.none()
    }

    // MARK: - Internals

    private static func pickRoadIndex(network: RoadNetwork, rng: inout Mulberry32) -> Int {
        guard !network.roads.isEmpty else { return 0 }
        let target = rng.next() * network.totalLengthMeters
        return network.roadIndex(forDistance: target)
    }

    private static func place(
        _ car: inout CarState,
        index: Int,
        network: RoadNetwork,
        contract: MapContract,
        laneOffsetDegrees: Double
    ) {
        guard !network.roads.isEmpty else { return }
        let roadIndex = min(max(car.roadIndex, 0), network.roads.count - 1)
        let road = network.roads[roadIndex]
        let located = locate(road: road, distance: car.distanceM)
        var coordinate = located.coordinate
        var heading = located.bearing

        if car.direction == -1 {
            heading = heading + 180.0
            if heading >= 360.0 { heading -= 360.0 }
        }

        // Perpendicular lane offset. Traffic keeps to one side of its heading,
        // so opposite directions on the same road use opposite lanes.
        let headingRad = heading * Double.pi / 180.0
        let east = sin(headingRad)
        let north = cos(headingRad)
        let side = 1.0
        let offsetEast = -north * side * laneOffsetDegrees
        let offsetNorth = east * side * laneOffsetDegrees
        coordinate = Coordinate(
            longitude: coordinate.longitude + offsetEast,
            latitude: coordinate.latitude + offsetNorth
        )

        car.roadIndex = roadIndex
        car.longitude = coordinate.longitude
        car.latitude = coordinate.latitude
        car.headingDegrees = heading
        car.speedBand = SpeedBand.band(for: car.speedMps, contract: contract)
    }

    private static func locate(road: RoadGeometry, distance: Double) -> (coordinate: Coordinate, bearing: Double) {
        let cumulative = road.cumulativeMeters
        let clamped = min(max(distance, 0), road.lengthMeters)
        let lastSegment = max(road.coordinates.count - 2, 0)

        var low = 0
        var high = lastSegment
        while low < high {
            let mid = (low + high + 1) / 2
            if cumulative[mid] <= clamped {
                low = mid
            } else {
                high = mid - 1
            }
        }
        let segment = min(max(low, 0), lastSegment)
        let start = road.coordinates[segment]
        let end = road.coordinates[min(segment + 1, road.coordinates.count - 1)]
        let segmentStart = cumulative[segment]
        let segmentLength = cumulative[min(segment + 1, cumulative.count - 1)] - segmentStart
        let t = segmentLength > 0 ? min(max((clamped - segmentStart) / segmentLength, 0), 1) : 0

        let longitude = start.longitude + (end.longitude - start.longitude) * t
        let latitude = start.latitude + (end.latitude - start.latitude) * t

        let midLat = (start.latitude + end.latitude) * 0.5 * Double.pi / 180.0
        let dx = (end.longitude - start.longitude) * 111320.0 * cos(midLat)
        let dy = (end.latitude - start.latitude) * 110570.0
        var bearing = atan2(dx, dy) * 180.0 / Double.pi
        if bearing < 0 { bearing += 360.0 }

        return (Coordinate(longitude: longitude, latitude: latitude), bearing)
    }
}
