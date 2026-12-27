#if os(iOS)
import Foundation
import Combine
import Bow
import FoodienodMapCore

/// Owns the simulation, the 20 Hz ticker, selection, follow mode and cleanup.
public final class FoodienodMapController: ObservableObject {
    public static let followZoom: Double = 15.0

    public let contract: MapContract
    public let network: RoadNetwork
    public let simulation: CarSimulation
    public let geometryBuffer: CarGeometryBuffer
    public let geoJSONBuilder: CarGeoJSONBuilder
    private let driversByCarId: [String: DriverProfile]

    @Published public private(set) var isPaused = false
    @Published public private(set) var speedScale: Double
    @Published public private(set) var selectedCarID: String
    @Published public private(set) var selectedCarIndex: Int
    /// False after the selected car is tapped again to close its popup.
    @Published public private(set) var isPopupOpen = true
    /// A popup fades out over 5 s after it opens if no car is tapped again.
    public static let popupFadeSeconds: CFAbsoluteTime = 5.0
    private var popupOpenedAt: CFAbsoluteTime = CFAbsoluteTimeGetCurrent()

    /// Opacity from the 5 s auto fade after the popup opens.
    public var popupAutoAlpha: Double {
        let elapsed = CFAbsoluteTimeGetCurrent() - popupOpenedAt
        return max(0, min(1, 1 - elapsed / Self.popupFadeSeconds))
    }

    /// True while the popup is open and has not yet faded out.
    public var isPopupVisible: Bool {
        isPopupOpen && popupAutoAlpha > 0.01
    }

    /// Close the popup once its 5 s auto fade has finished.
    public func refreshPopupState() {
        if isPopupOpen && popupAutoAlpha <= 0.01 {
            isPopupOpen = false
        }
    }
    @Published public var isFollowing = false
    /// Incremented on each zoom button press; the map view reads the latest command.
    @Published public private(set) var zoomCommand: MapZoomCommand?

    public var onFrame: ((String, CarState?) -> Void)?
    public private(set) var tickCount = 0

    private var timer: DispatchSourceTimer?
    private var lastTickTime: CFAbsoluteTime = 0
    private var isVisible = false
    private var zoomCounter = 0

    public var carCount: Int { simulation.carCount }

    /// Driver profile for the selected car.
    public var selectedDriver: DriverProfile? {
        driversByCarId[selectedCarID]
    }

    /// Self-reported destination for the selected driver, if any.
    public var selectedDestination: DriverDestination? {
        selectedDriver?.destination
    }

    public var selectedCar: CarState? {
        guard selectedCarIndex >= 0, selectedCarIndex < simulation.cars.count else { return nil }
        return simulation.cars[selectedCarIndex]
    }

    public init(data: MapData) {
        let net = RoadNetwork(roadsFile: data.roadsFile)
        let sim = CarSimulation(contract: data.contract, network: net)

        contract = data.contract
        network = net
        simulation = sim
        geometryBuffer = CarGeometryBuffer(capacity: data.contract.simulation.carCount)
        geoJSONBuilder = CarGeoJSONBuilder()
        var byCar: [String: DriverProfile] = [:]
        for driver in data.drivers { byCar[driver.carId] = driver }
        driversByCarId = byCar
        speedScale = data.contract.simulation.defaultSpeedScale

        let selected = sim.carIndex(forID: data.contract.simulation.selectedCarId).toOptional() ?? 0
        let clampedIndex = min(max(selected, 0), max(sim.carCount - 1, 0))
        selectedCarIndex = clampedIndex
        selectedCarID = sim.carCount > 0 ? sim.cars[clampedIndex].id : data.contract.simulation.selectedCarId
    }

    deinit {
        stopTicker()
        onFrame = nil
    }

    // MARK: - Lifecycle

    /// Call when the map becomes visible or hidden (tab switch, scene phase).
    public func setVisible(_ visible: Bool) {
        isVisible = visible
        if visible {
            startTicker()
            emitFrame()
        } else {
            stopTicker()
        }
    }

    public func togglePause() {
        setPaused(!isPaused)
    }

    public func setPaused(_ paused: Bool) {
        isPaused = paused
        if paused {
            stopTicker()
        } else {
            startTicker()
        }
    }

    // MARK: - Speed

    public func cycleSpeedScale() {
        let scales = contract.simulation.speedScales
        guard !scales.isEmpty else { return }
        if let index = scales.firstIndex(of: speedScale) {
            speedScale = scales[(index + 1) % scales.count]
        } else {
            speedScale = contract.simulation.defaultSpeedScale
        }
    }

    public func setSpeedScale(_ scale: Double) {
        guard contract.simulation.speedScales.contains(scale) else { return }
        speedScale = scale
    }

    // MARK: - Selection and follow

    private func openPopup() {
        popupOpenedAt = CFAbsoluteTimeGetCurrent()
        isPopupOpen = true
    }

    public func selectCar(at index: Int) {
        guard index >= 0, index < simulation.carCount else { return }
        selectedCarIndex = index
        selectedCarID = simulation.cars[index].id
        openPopup()
        emitFrame()
    }

    public func selectCar(id: String) {
        simulation.carIndex(forID: id).fold({ () -> Void in
            // Unknown id: keep the current selection.
        }, { index in
            self.selectCar(at: index)
        })
    }

    public func selectNearest(longitude: Double, latitude: Double) {
        simulation.nearestCar(toLongitude: longitude, latitude: latitude).fold({ () -> Void in
            // No car near the tap: keep the current selection.
        }, { index in
            // Tapping the selected car again closes its popup; after it has
            // faded out, tapping the same car opens it again.
            if index == self.selectedCarIndex {
                if self.isPopupVisible {
                    self.isPopupOpen = false
                } else {
                    self.openPopup()
                }
                self.emitFrame()
            } else {
                self.selectCar(at: index)
            }
        })
    }

    public func setFollowing(_ following: Bool) {
        isFollowing = following
        if following {
            emitFrame()
        }
    }

    // MARK: - Zoom controls

    /// Ask the map to zoom in (+1) or out (-1).
    public func requestZoom(_ delta: Double) {
        guard delta != 0 else { return }
        zoomCounter += 1
        zoomCommand = MapZoomCommand(id: zoomCounter, delta: delta)
    }

    /// Re-send the current frame, e.g. after the map style finishes loading.
    public func refreshFrame() {
        emitFrame()
    }

    // MARK: - Ticker

    private func startTicker() {
        guard timer == nil, isVisible, !isPaused else { return }
        let interval = 1.0 / Double(max(contract.simulation.tickHz, 1))
        lastTickTime = CFAbsoluteTimeGetCurrent()

        let source = DispatchSource.makeTimerSource(queue: .main)
        source.schedule(
            deadline: .now() + interval,
            repeating: interval,
            leeway: .milliseconds(2)
        )
        source.setEventHandler { [weak self] in
            self?.handleTick()
        }
        timer = source
        source.resume()
    }

    private func stopTicker() {
        guard let source = timer else { return }
        source.setEventHandler {}
        source.cancel()
        timer = nil
    }

    private func handleTick() {
        guard isVisible, !isPaused else { return }
        let now = CFAbsoluteTimeGetCurrent()
        let elapsed = now - lastTickTime
        lastTickTime = now
        let tickHz = Double(max(contract.simulation.tickHz, 1))

        // Clamp to one tick so a slow frame never makes cars jump.
        let dtFactor = elapsed <= 0 ? 0 : min(max(elapsed * tickHz, 0), 1)
        guard dtFactor > 0 else {
            emitFrame()
            return
        }

        simulation.tick(speedScale: speedScale, dtFactor: dtFactor)
        tickCount += 1
        emitFrame()
    }

    private func emitFrame() {
        geometryBuffer.update(from: simulation)
        let selected = Option<Int>.some(selectedCarIndex)
        let geojson = geoJSONBuilder.build(simulation: simulation, selectedIndex: selected)
        onFrame?(geojson, selectedCar)
    }
}
/// One zoom button press for the map view to apply.
public struct MapZoomCommand: Equatable {
    public let id: Int
    public let delta: Double

    public init(id: Int, delta: Double) {
        self.id = id
        self.delta = delta
    }
}
#endif
