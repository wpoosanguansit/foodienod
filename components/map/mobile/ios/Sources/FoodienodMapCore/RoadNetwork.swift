import Foundation
import Bow

/// A longitude/latitude point.
public struct Coordinate: Equatable {
    public let longitude: Double
    public let latitude: Double

    public init(longitude: Double, latitude: Double) {
        self.longitude = longitude
        self.latitude = latitude
    }
}

/// A road polyline with cumulative metric distances.
public struct RoadGeometry: Equatable {
    public let id: String
    public let name: String
    public let coordinates: [Coordinate]
    /// `cumulativeMeters[i]` is the distance from the first point to point `i`.
    public let cumulativeMeters: [Double]
    public let lengthMeters: Double

    public init?(id: String, name: String, points: [[Double]]) {
        var coordinates: [Coordinate] = []
        coordinates.reserveCapacity(points.count)
        for point in points where point.count >= 2 {
            coordinates.append(Coordinate(longitude: point[0], latitude: point[1]))
        }
        guard coordinates.count >= 2 else { return nil }

        var cumulative: [Double] = [0]
        cumulative.reserveCapacity(coordinates.count)
        var total = 0.0
        for index in 1..<coordinates.count {
            total += Self.meters(from: coordinates[index - 1], to: coordinates[index])
            cumulative.append(total)
        }

        self.id = id
        self.name = name
        self.coordinates = coordinates
        self.cumulativeMeters = cumulative
        self.lengthMeters = total
    }

    /// Local equirectangular distance in metres, as defined by the shared contract.
    public static func meters(from a: Coordinate, to b: Coordinate) -> Double {
        let midLat = (a.latitude + b.latitude) * 0.5 * Double.pi / 180.0
        let dx = (b.longitude - a.longitude) * 111320.0 * cos(midLat)
        let dy = (b.latitude - a.latitude) * 110570.0
        return hypot(dx, dy)
    }
}

public enum RoadNetworkError: Error, Equatable {
    case noRoads
}

/// All roads plus a cumulative length table for length-weighted selection.
public struct RoadNetwork: Equatable {
    public let roads: [RoadGeometry]
    /// `cumulativeRoadMeters[i]` is the summed length of roads `0...i`.
    public let cumulativeRoadMeters: [Double]
    public let totalLengthMeters: Double

    public init(roadsFile: RoadsFile) {
        var built: [RoadGeometry] = []
        built.reserveCapacity(roadsFile.roads.count)
        for road in roadsFile.roads {
            if let geometry = RoadGeometry(id: road.id, name: road.name, points: road.points) {
                built.append(geometry)
            }
        }
        self.init(roads: built)
    }

    public init(roads: [RoadGeometry]) {
        self.roads = roads
        var cumulative: [Double] = []
        cumulative.reserveCapacity(roads.count)
        var total = 0.0
        for road in roads {
            total += road.lengthMeters
            cumulative.append(total)
        }
        self.cumulativeRoadMeters = cumulative
        self.totalLengthMeters = total
    }

    public static func build(from roadsFile: RoadsFile) -> Either<RoadNetworkError, RoadNetwork> {
        let network = RoadNetwork(roadsFile: roadsFile)
        if network.roads.isEmpty {
            return Either<RoadNetworkError, RoadNetwork>.left(.noRoads)
        }
        return Either<RoadNetworkError, RoadNetwork>.right(network)
    }

    /// Returns the road index for a length-weighted target distance in `[0, totalLength]`.
    public func roadIndex(forDistance target: Double) -> Int {
        guard !roads.isEmpty else { return 0 }
        let clamped = min(max(target, 0), totalLengthMeters)
        var low = 0
        var high = cumulativeRoadMeters.count - 1
        while low < high {
            let mid = (low + high) / 2
            if cumulativeRoadMeters[mid] >= clamped {
                high = mid
            } else {
                low = mid + 1
            }
        }
        return low
    }
}
