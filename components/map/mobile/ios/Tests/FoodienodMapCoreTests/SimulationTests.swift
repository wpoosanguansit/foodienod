import XCTest
import Bow
@testable import FoodienodMapCore

final class SimulationTests: XCTestCase {
    private func loadData() throws -> MapData {
        let result = MapResources.load()
        let data: MapData? = result.fold({ _ in nil }, { $0 })
        guard let loaded = data else {
            throw NSError(domain: "FoodienodMapCoreTests", code: 1, userInfo: nil)
        }
        return loaded
    }

    private func makeSimulation(_ data: MapData) -> CarSimulation {
        let network = RoadNetwork(roadsFile: data.roadsFile)
        return CarSimulation(contract: data.contract, network: network)
    }

    func testContractAndResourcesLoad() throws {
        let data = try loadData()
        let contract = data.contract

        XCTAssertEqual(contract.provider.map, "MapLibre")
        XCTAssertEqual(contract.provider.styleUrl, OpenFreeMap.styleURLString)
        XCTAssertEqual(contract.provider.attribution, OpenFreeMap.attribution)
        XCTAssertEqual(contract.simulation.carCount, 1000)
        XCTAssertEqual(contract.simulation.tickHz, 20)
        XCTAssertEqual(contract.simulation.seed, 20261227)
        XCTAssertEqual(contract.simulation.speedScales, [0.5, 1, 2, 4])
        XCTAssertEqual(contract.simulation.defaultSpeedScale, 1)
        XCTAssertEqual(contract.simulation.speedMinMps, 6)
        XCTAssertEqual(contract.simulation.speedMaxMps, 15)
        XCTAssertEqual(contract.simulation.selectedCarId, "car-0001")
        XCTAssertEqual(contract.simulation.laneOffsetDegrees, 0.00004)
        XCTAssertEqual(contract.simulation.minGapMeters, 7)
        XCTAssertEqual(contract.rendering.maxUpdateHz, 20)
        XCTAssertEqual(contract.rendering.fastThresholdMps, 12)
        XCTAssertEqual(contract.rendering.slowThresholdMps, 8)
    }

    func testRoadsMatchSharedSummary() throws {
        let data = try loadData()
        let roads = data.roadsFile.roads
        XCTAssertEqual(roads.count, 613)

        let points = roads.reduce(0) { $0 + $1.points.count }
        XCTAssertEqual(points, 4914)

        let network = RoadNetwork(roadsFile: data.roadsFile)
        XCTAssertEqual(network.roads.count, 613)
        XCTAssertEqual(network.totalLengthMeters, 346830, accuracy: 2500)

        for road in network.roads {
            XCTAssertEqual(road.coordinates.count, road.cumulativeMeters.count)
            XCTAssertGreaterThan(road.lengthMeters, 0)
        }
    }

    func testDriversAndDestinationsLoad() throws {
        let data = try loadData()
        XCTAssertEqual(data.drivers.count, 1000)
        XCTAssertEqual(Set(data.drivers.map { $0.carId }).count, 1000)
        XCTAssertEqual(data.drivers.filter { $0.destination != nil }.count, 402)
        let first = data.driver(forCar: "car-0001")
        XCTAssertEqual(first?.name, "Maya Chen")
        XCTAssertEqual(first?.vehicle, "Black Ford Escape")
        XCTAssertTrue((first?.rating ?? 0) >= 4.5 && (first?.rating ?? 0) <= 5.0)
        XCTAssertEqual(first?.destination?.name, "Japantown Peace Plaza")
        let destination = first?.destination
        XCTAssertTrue((destination?.lng ?? 0) >= -122.44 && (destination?.lng ?? 0) <= -122.389)
        XCTAssertTrue((destination?.lat ?? 0) >= 37.762 && (destination?.lat ?? 0) <= 37.805)
        XCTAssertNil(data.driver(forCar: "car-9999"))
        let noDestination = data.drivers.first { $0.destination == nil }
        XCTAssertNotNil(noDestination)
        let driversFile = MapResources.loadDrivers()
        let count: Int? = driversFile.fold({ _ in nil }, { $0.drivers.count })
        XCTAssertEqual(count, 1000)
    }

    func testMulberry32MatchesSharedReference() {
        var rng = Mulberry32(seed: 20261227)
        let expected = [
            0.43060508067719638,
            0.31953107891604304,
            0.64377868361771107,
            0.97008627606555820,
            0.70108273252844810
        ]
        for value in expected {
            XCTAssertEqual(rng.next(), value, accuracy: 1e-15)
        }
    }

    func testInitialisationIsDeterministicAndValid() throws {
        let data = try loadData()
        let a = makeSimulation(data)
        let b = makeSimulation(data)

        XCTAssertEqual(a.cars.count, 1000)
        XCTAssertEqual(a.cars, b.cars)
        XCTAssertEqual(a.cars.first?.id, "car-0001")
        XCTAssertEqual(a.cars.last?.id, "car-1000")

        for (index, car) in a.cars.enumerated() {
            XCTAssertEqual(car.id, String(format: "car-%04d", index + 1))
            XCTAssertTrue(car.direction == 1 || car.direction == -1)
            XCTAssertGreaterThanOrEqual(car.speedMps, 6)
            XCTAssertLessThanOrEqual(car.speedMps, 15)
            XCTAssertGreaterThanOrEqual(car.distanceM, 0)
            XCTAssertLessThanOrEqual(car.distanceM, a.network.roads[car.roadIndex].lengthMeters)
            XCTAssertGreaterThanOrEqual(car.headingDegrees, 0)
            XCTAssertLessThan(car.headingDegrees, 360)
            XCTAssertTrue(car.longitude.isFinite)
            XCTAssertTrue(car.latitude.isFinite)
        }
    }

    func testCarsKeepMinimumGapOnSameRoadAndDirection() throws {
        let data = try loadData()
        let sim = makeSimulation(data)
        let minGap = data.contract.simulation.minGapMeters
        for _ in 0..<300 {
            sim.tick(speedScale: 4, dtFactor: 1.0)
            var groups: [Int: [Int]] = [:]
            for index in sim.cars.indices {
                let car = sim.cars[index]
                let key = car.roadIndex * 2 + (car.direction > 0 ? 1 : 0)
                groups[key, default: []].append(index)
            }
            for (_, indices) in groups where indices.count > 1 {
                let sorted = indices.sorted { a, b in
                    if sim.cars[a].distanceM != sim.cars[b].distanceM { return sim.cars[a].distanceM < sim.cars[b].distanceM }
                    return a < b
                }
                let roadLength = sim.network.roads[sim.cars[sorted[0]].roadIndex].lengthMeters
                for k in 1..<sorted.count {
                    let ahead = sorted[k - 1]
                    let behind = sorted[k]
                    if sim.cars[ahead].distanceM <= 0.001 || sim.cars[behind].distanceM >= roadLength - 0.001 { continue }
                    let gap = sim.cars[behind].distanceM - sim.cars[ahead].distanceM
                    XCTAssertGreaterThanOrEqual(gap, minGap - 1e-6, "gap \(gap) between cars \(ahead) and \(behind)")
                }
            }
        }
    }

    func testDeterministicAfterTicks() throws {
        let data = try loadData()
        let a = makeSimulation(data)
        let b = makeSimulation(data)
        for _ in 0..<40 {
            a.tick(speedScale: 2, dtFactor: 0.75)
            b.tick(speedScale: 2, dtFactor: 0.75)
        }
        XCTAssertEqual(a.cars, b.cars)
        XCTAssertEqual(a.tickCount, 40)
    }

    func testCarCountStaysAt1000AfterRespawns() throws {
        let data = try loadData()
        let sim = makeSimulation(data)

        for _ in 0..<600 {
            sim.tick(speedScale: 4, dtFactor: 1.0)
            XCTAssertEqual(sim.cars.count, 1000)
        }

        for (index, car) in sim.cars.enumerated() {
            XCTAssertEqual(car.id, String(format: "car-%04d", index + 1))
            XCTAssertGreaterThanOrEqual(car.speedMps, 6)
            XCTAssertLessThanOrEqual(car.speedMps, 15)
            XCTAssertTrue(car.longitude.isFinite && car.latitude.isFinite)
            XCTAssertGreaterThanOrEqual(car.headingDegrees, 0)
            XCTAssertLessThan(car.headingDegrees, 360)
        }
    }

    func testMovementIsBoundedToTickDistance() throws {
        let data = try loadData()
        let sim = makeSimulation(data)
        let before = sim.cars
        let scale = 4.0
        let tickHz = Double(data.contract.simulation.tickHz)
        let maxStep = data.contract.simulation.speedMaxMps * scale / tickHz

        sim.tick(speedScale: scale, dtFactor: 1.0)

        for (index, car) in sim.cars.enumerated() {
            let previous = before[index]
            if car.roadIndex == previous.roadIndex {
                let delta = abs(car.distanceM - previous.distanceM)
                XCTAssertLessThanOrEqual(delta, maxStep + 1e-9)
                XCTAssertGreaterThanOrEqual(delta, 0)
            } else {
                // Respawned at the matching end of a new road.
                let roadLength = sim.network.roads[car.roadIndex].lengthMeters
                XCTAssertTrue(car.direction == 1
                    ? abs(car.distanceM) < 1e-9
                    : abs(car.distanceM - roadLength) < 1e-9)
                XCTAssertGreaterThanOrEqual(car.speedMps, 6)
                XCTAssertLessThanOrEqual(car.speedMps, 15)
            }
        }
    }

    func testSlowFrameDoesNotJump() throws {
        let data = try loadData()
        let clamped = makeSimulation(data)
        let huge = makeSimulation(data)

        clamped.tick(speedScale: 2, dtFactor: 1.0)
        huge.tick(speedScale: 2, dtFactor: 100.0)

        XCTAssertEqual(clamped.cars, huge.cars)
    }

    func testZeroSpeedScaleDoesNotMove() throws {
        let data = try loadData()
        let sim = makeSimulation(data)
        let before = sim.cars
        sim.tick(speedScale: 0, dtFactor: 1.0)
        XCTAssertEqual(sim.cars, before)
    }

    func testSpeedBandThresholdsAndColors() throws {
        let data = try loadData()
        let contract = data.contract

        XCTAssertEqual(SpeedBand.band(for: 12.0, contract: contract), .fast)
        XCTAssertEqual(SpeedBand.band(for: 15.0, contract: contract), .fast)
        XCTAssertEqual(SpeedBand.band(for: 11.999, contract: contract), .medium)
        XCTAssertEqual(SpeedBand.band(for: 8.0, contract: contract), .medium)
        XCTAssertEqual(SpeedBand.band(for: 7.999, contract: contract), .slow)

        XCTAssertEqual(SpeedBand.fast.color(in: contract), contract.colors.fast)
        XCTAssertEqual(SpeedBand.medium.color(in: contract), contract.colors.medium)
        XCTAssertEqual(SpeedBand.slow.color(in: contract), contract.colors.slow)
    }

    func testSelectionAndNearestCar() throws {
        let data = try loadData()
        let sim = makeSimulation(data)
        let target = sim.cars[42]

        let index = sim.nearestCar(toLongitude: target.longitude, latitude: target.latitude)
            .toOptional()
        XCTAssertEqual(index, 42)

        let byID = sim.carIndex(forID: "car-0043").toOptional()
        XCTAssertEqual(byID, 42)

        let missing = sim.carIndex(forID: "car-9999").toOptional()
        XCTAssertNil(missing)

        let farAway = sim.nearestCar(toLongitude: -100.0, latitude: 10.0).toOptional()
        XCTAssertNil(farAway)
    }

    func testGeometryBufferAndGeoJSON() throws {
        let data = try loadData()
        let sim = makeSimulation(data)
        let buffer = CarGeometryBuffer(capacity: 1000)
        buffer.update(from: sim)
        XCTAssertEqual(buffer.positions.count, 2000)
        XCTAssertEqual(buffer.headings.count, 1000)
        XCTAssertEqual(buffer.positions[0], sim.cars[0].longitude)
        XCTAssertEqual(buffer.positions[1], sim.cars[0].latitude)

        let builder = CarGeoJSONBuilder()
        let geojson = builder.build(simulation: sim, selectedIndex: Option<Int>.some(0))
        let object = try JSONSerialization.jsonObject(with: Data(geojson.utf8))
        guard let root = object as? [String: Any],
              let features = root["features"] as? [[String: Any]] else {
            XCTFail("GeoJSON root is invalid")
            return
        }
        XCTAssertEqual(root["type"] as? String, "FeatureCollection")
        XCTAssertEqual(features.count, 1000)

        let first = features[0]
        let firstProps = first["properties"] as? [String: Any]
        XCTAssertEqual(firstProps?["id"] as? String, "car-0001")
        XCTAssertEqual(firstProps?["color"] as? String, data.contract.colors.selected)
        XCTAssertEqual(firstProps?["radius"] as? Double, data.contract.rendering.selectedRadiusPx)
        XCTAssertEqual(firstProps?["selected"] as? Bool, true)

        let secondProps = features[1]["properties"] as? [String: Any]
        XCTAssertEqual(secondProps?["selected"] as? Bool, false)
        XCTAssertEqual(secondProps?["radius"] as? Double, data.contract.rendering.circleRadiusPx)
        XCTAssertNotEqual(secondProps?["color"] as? String, data.contract.colors.selected)

        let geometry = first["geometry"] as? [String: Any]
        XCTAssertEqual(geometry?["type"] as? String, "Point")
        let coordinates = geometry?["coordinates"] as? [Double]
        XCTAssertEqual(coordinates?.count, 2)

        // Building again reuses the builder and keeps a valid 1,000-car document.
        sim.tick(speedScale: 1, dtFactor: 1)
        buffer.update(from: sim)
        XCTAssertEqual(buffer.positions.count, 2000)
        let next = builder.build(simulation: sim, selectedIndex: Option<Int>.some(0))
        let nextObject = try JSONSerialization.jsonObject(with: Data(next.utf8))
        let nextFeatures = (nextObject as? [String: Any])?["features"] as? [[String: Any]]
        XCTAssertEqual(nextFeatures?.count, 1000)
    }
}
