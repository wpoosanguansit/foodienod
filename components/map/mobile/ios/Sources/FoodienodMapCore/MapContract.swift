import Foundation
import Bow

/// Shared visual and simulation contract from `contract.json`.
public struct MapContract: Codable, Equatable {
    public struct Provider: Codable, Equatable {
        public let map: String
        public let tiles: String
        public let styleUrl: String
        public let attribution: String
    }

    public struct View: Codable, Equatable {
        public let center: [Double]
        public let zoom: Double
        public let minZoom: Double
        public let maxZoom: Double
        public let pitch: Double
        public let bearing: Double
    }

    public struct Simulation: Codable, Equatable {
        public let carCount: Int
        public let tickHz: Int
        public let seed: Int
        public let speedMinMps: Double
        public let speedMaxMps: Double
        public let speedScales: [Double]
        public let defaultSpeedScale: Double
        public let laneOffsetDegrees: Double
        public let minGapMeters: Double
        public let selectedCarId: String
        public let prng: String
    }

    public struct Colors: Codable, Equatable {
        public let fast: String
        public let medium: String
        public let slow: String
        public let selected: String
        public let stroke: String
        public let background: String
    }

    public struct Rendering: Codable, Equatable {
        public let circleRadiusPx: Double
        public let selectedRadiusPx: Double
        public let strokeWidthPx: Double
        public let maxUpdateHz: Int
        public let fastThresholdMps: Double
        public let slowThresholdMps: Double
    }

    public let version: Int
    public let name: String
    public let city: String
    public let provider: Provider
    public let view: View
    public let simulation: Simulation
    public let colors: Colors
    public let rendering: Rendering
}

/// Decodable model of `roads.json`.
public struct RoadsFile: Codable, Equatable {
    public struct Bounds: Codable, Equatable {
        public let west: Double
        public let east: Double
        public let south: Double
        public let north: Double
    }

    public struct Road: Codable, Equatable {
        public let id: String
        public let name: String
        /// Each point is `[longitude, latitude]`.
        public let points: [[Double]]
    }

    public let version: Int
    public let city: String
    public let note: String?
    public let bounds: Bounds?
    public let center: [Double]
    public let roads: [Road]
}

/// A self-reported destination from `drivers.json`.
public struct DriverDestination: Codable, Equatable {
    public let name: String
    public let address: String
    public let lng: Double
    public let lat: Double
}

/// One driver profile from `drivers.json`.
public struct DriverProfile: Codable, Equatable {
    public let carId: String
    public let name: String
    public let vehicle: String
    public let rating: Double
    public let trips: Int
    /// Self-reported destination, or nil when the driver did not enter one.
    public let destination: DriverDestination?
}

/// Decodable model of `drivers.json`.
public struct DriversFile: Codable, Equatable {
    public let version: Int
    public let city: String
    public let note: String?
    public let destinationCount: Int?
    public let drivers: [DriverProfile]
}

public struct MapData: Equatable {
    public let contract: MapContract
    public let roadsFile: RoadsFile
    public let drivers: [DriverProfile]
    private let driversByCarId: [String: DriverProfile]

    public init(contract: MapContract, roadsFile: RoadsFile, drivers: [DriverProfile] = []) {
        self.contract = contract
        self.roadsFile = roadsFile
        self.drivers = drivers
        var byId: [String: DriverProfile] = [:]
        for driver in drivers { byId[driver.carId] = driver }
        self.driversByCarId = byId
    }

    public func driver(forCar carId: String) -> DriverProfile? {
        return driversByCarId[carId]
    }
}

public enum MapDataError: Error, Equatable, CustomStringConvertible {
    case missingResource(String)
    case invalidResource(String, String)

    public var description: String {
        switch self {
        case .missingResource(let name):
            return "Missing resource \(name).json"
        case .invalidResource(let name, let reason):
            return "Invalid resource \(name).json: \(reason)"
        }
    }
}

/// Loads the bundled contract and road network from the package resources.
public enum MapResources {
    public static func load() -> Either<MapDataError, MapData> {
        return load(bundle: .module)
    }

    public static func load(bundle: Bundle) -> Either<MapDataError, MapData> {
        return loadContract(bundle: bundle).fold({ error in
            Either<MapDataError, MapData>.left(error)
        }, { contract in
            loadRoads(bundle: bundle).fold({ error in
                Either<MapDataError, MapData>.left(error)
            }, { roads in
                loadDrivers(bundle: bundle).fold({ error in
                    Either<MapDataError, MapData>.left(error)
                }, { drivers in
                    Either<MapDataError, MapData>.right(
                        MapData(contract: contract, roadsFile: roads, drivers: drivers.drivers)
                    )
                })
            })
        })
    }

    public static func loadContract() -> Either<MapDataError, MapContract> {
        return loadContract(bundle: .module)
    }

    public static func loadContract(bundle: Bundle) -> Either<MapDataError, MapContract> {
        return loadDecodable(MapContract.self, named: "contract", bundle: bundle)
    }

    public static func loadRoads() -> Either<MapDataError, RoadsFile> {
        return loadRoads(bundle: .module)
    }

    public static func loadRoads(bundle: Bundle) -> Either<MapDataError, RoadsFile> {
        return loadDecodable(RoadsFile.self, named: "roads", bundle: bundle)
    }

    public static func loadDrivers() -> Either<MapDataError, DriversFile> {
        return loadDrivers(bundle: .module)
    }

    public static func loadDrivers(bundle: Bundle) -> Either<MapDataError, DriversFile> {
        return loadDecodable(DriversFile.self, named: "drivers", bundle: bundle)
    }

    private static func loadDecodable<T: Decodable>(
        _ type: T.Type,
        named name: String,
        bundle: Bundle
    ) -> Either<MapDataError, T> {
        guard let url = resourceURL(named: name, bundle: bundle) else {
            return Either<MapDataError, T>.left(.missingResource(name))
        }
        do {
            let data = try Data(contentsOf: url)
            let value = try JSONDecoder().decode(T.self, from: data)
            return Either<MapDataError, T>.right(value)
        } catch {
            return Either<MapDataError, T>.left(.invalidResource(name, String(describing: error)))
        }
    }

    private static func resourceURL(named name: String, bundle: Bundle) -> URL? {
        if let url = bundle.url(forResource: name, withExtension: "json") {
            return url
        }
        return bundle.url(forResource: name, withExtension: "json", subdirectory: "Resources")
    }
}
