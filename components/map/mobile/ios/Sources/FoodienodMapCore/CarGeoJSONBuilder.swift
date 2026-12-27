import Foundation
import Bow

/// Reusable flat typed buffers for car positions and headings.
public final class CarGeometryBuffer {
    /// Flat `[lng, lat, lng, lat, ...]` pairs.
    public private(set) var positions: [Double] = []
    public private(set) var headings: [Double] = []

    public init(capacity: Int = 1000) {
        positions.reserveCapacity(capacity * 2)
        headings.reserveCapacity(capacity)
    }

    public func update(from simulation: CarSimulation) {
        positions.removeAll(keepingCapacity: true)
        headings.removeAll(keepingCapacity: true)
        for car in simulation.cars {
            positions.append(car.longitude)
            positions.append(car.latitude)
            headings.append(car.headingDegrees)
        }
    }
}

/// Builds one GeoJSON FeatureCollection for all 1,000 cars, reusing its buffer.
public final class CarGeoJSONBuilder {
    private var output = ""

    public init() {
        output.reserveCapacity(192 * 1024)
    }

    public func build(
        simulation: CarSimulation,
        selectedIndex: Option<Int> = Option<Int>.none()
    ) -> String {
        let contract = simulation.contract
        let selected = selectedIndex.toOptional()

        output.removeAll(keepingCapacity: true)
        output.append("{\"type\":\"FeatureCollection\",\"features\":[")

        for (index, car) in simulation.cars.enumerated() {
            if index > 0 { output.append(",") }
            let isSelected = selected == index
            let color = isSelected ? contract.colors.selected : car.speedBand.color(in: contract)
            let radius = isSelected
                ? contract.rendering.selectedRadiusPx
                : contract.rendering.circleRadiusPx

            output.append("{\"type\":\"Feature\",\"id\":\"")
            output.append(car.id)
            output.append("\",\"properties\":{\"id\":\"")
            output.append(car.id)
            output.append("\",\"band\":\"")
            output.append(car.speedBand.rawValue)
            output.append("\",\"color\":\"")
            output.append(color)
            output.append("\",\"radius\":")
            output.append(String(radius))
            output.append(",\"heading\":")
            output.append(String(car.headingDegrees))
            output.append(",\"speed\":")
            output.append(String(car.speedMps))
            output.append(",\"selected\":")
            output.append(isSelected ? "true" : "false")
            output.append("},\"geometry\":{\"type\":\"Point\",\"coordinates\":[")
            output.append(String(car.longitude))
            output.append(",")
            output.append(String(car.latitude))
            output.append("]}}")
        }

        output.append("]}")
        return output
    }
}
