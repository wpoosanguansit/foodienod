#if os(iOS)
import SwiftUI
import UIKit
import CoreLocation
import MapLibre
import FoodienodMapCore

/// SwiftUI wrapper around `MLNMapView` with one GeoJSON source and one circle layer.
struct FoodienodMapRepresentable: UIViewRepresentable {
    @ObservedObject var controller: FoodienodMapController

    func makeCoordinator() -> Coordinator {
        Coordinator(controller: controller)
    }

    func makeUIView(context: Context) -> MLNMapView {
        let view = controller.contract.view
        let styleURL = URL(string: controller.contract.provider.styleUrl) ?? OpenFreeMap.styleURL
        let mapView = MLNMapView(frame: .zero, styleURL: styleURL)
        mapView.delegate = context.coordinator
        mapView.minimumZoomLevel = view.minZoom
        mapView.maximumZoomLevel = view.maxZoom
        mapView.autoresizingMask = [.flexibleWidth, .flexibleHeight]

        let center = CLLocationCoordinate2D(
            latitude: view.center.count > 1 ? view.center[1] : 37.783,
            longitude: view.center.count > 0 ? view.center[0] : -122.412
        )
        mapView.setCenter(center, zoomLevel: view.zoom, animated: false)

        let tap = UITapGestureRecognizer(
            target: context.coordinator,
            action: #selector(Coordinator.handleTap(_:))
        )
        mapView.addGestureRecognizer(tap)

        context.coordinator.attach(to: mapView)
        return mapView
    }

    func updateUIView(_ uiView: MLNMapView, context: Context) {}

    static func dismantleUIView(_ uiView: MLNMapView, coordinator: Coordinator) {
        coordinator.detach()
    }

    final class Coordinator: NSObject, MLNMapViewDelegate {
        private let controller: FoodienodMapController
        private weak var mapView: MLNMapView?
        private var source: MLNShapeSource?
        private var destinationSource: MLNShapeSource?
        private var lastDestinationCarID = ""

        init(controller: FoodienodMapController) {
            self.controller = controller
        }

        func attach(to mapView: MLNMapView) {
            self.mapView = mapView
            controller.onFrame = { [weak self] geojson, selected in
                self?.render(geojson: geojson, selected: selected)
            }
        }

        func detach() {
            controller.onFrame = nil
            controller.setVisible(false)
            mapView?.delegate = nil
            source = nil
            destinationSource = nil
            lastDestinationCarID = ""
            mapView = nil
        }

        func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
            guard source == nil else { return }

            let empty = "{\"type\":\"FeatureCollection\",\"features\":[]}"
            guard let shape = try? MLNShape(
                data: Data(empty.utf8),
                encoding: String.Encoding.utf8.rawValue
            ) else { return }
            let source = MLNShapeSource(identifier: "foodienod-cars", shape: shape, options: nil)
            style.addSource(source)
            self.source = source

            // Top-down car icons, rotated by heading like a ride-hailing map.
            let colors = controller.contract.colors
            let carIcons: [(band: String, icon: String, color: String, selected: Bool)] = [
                ("fast", "car-fast", colors.fast, false),
                ("medium", "car-medium", colors.medium, false),
                ("slow", "car-slow", colors.slow, false),
                ("selected", "car-selected", colors.selected, true),
            ]
            for item in carIcons {
                let image = makeCarImage(
                    color: UIColor(hex: item.color),
                    size: item.selected ? 20 : 14,
                    selected: item.selected
                )
                style.setImage(image, forName: item.icon)
                let iconLayer = MLNSymbolStyleLayer(identifier: "cars-\(item.band)", source: source)
                if item.selected {
                    iconLayer.predicate = NSPredicate(format: "selected == YES")
                } else {
                    iconLayer.predicate = NSPredicate(format: "band == %@ AND selected == NO", item.band)
                }
                iconLayer.iconImageName = NSExpression(forConstantValue: item.icon)
                iconLayer.iconRotation = NSExpression(forKeyPath: "heading")
                iconLayer.iconRotationAlignment = NSExpression(forConstantValue: "map")
                iconLayer.iconAllowsOverlap = NSExpression(forConstantValue: true)
                iconLayer.iconIgnoresPlacement = NSExpression(forConstantValue: true)
                iconLayer.iconScale = NSExpression(forConstantValue: NSNumber(value: 1.0))
                style.addLayer(iconLayer)
            }

            // Purple pin for the selected driver's self-reported destination.
            let destinationSource = MLNShapeSource(identifier: "foodienod-destination", shape: shape, options: nil)
            let destinationLayer = MLNCircleStyleLayer(identifier: "foodienod-destination-layer", source: destinationSource)
            destinationLayer.circleColor = NSExpression(
                forConstantValue: UIColor(red: 0x6a / 255.0, green: 0x1b / 255.0, blue: 0x9a / 255.0, alpha: 1)
            )
            destinationLayer.circleRadius = NSExpression(forConstantValue: NSNumber(value: 8.0))
            destinationLayer.circleStrokeColor = NSExpression(forConstantValue: UIColor.white)
            destinationLayer.circleStrokeWidth = NSExpression(forConstantValue: NSNumber(value: 2.0))
            style.addSource(destinationSource)
            style.addLayer(destinationLayer)
            self.destinationSource = destinationSource

            // Draw the current frame now that the source exists.
            controller.refreshFrame()
        }

        private func render(geojson: String, selected: CarState?) {
            guard let source = source else { return }
            guard let shape = try? MLNShape(
                data: Data(geojson.utf8),
                encoding: String.Encoding.utf8.rawValue
            ) else { return }
            source.shape = shape
            updateDestination()

            if controller.isFollowing, let car = selected, let mapView = mapView {
                let coordinate = CLLocationCoordinate2D(
                    latitude: car.latitude,
                    longitude: car.longitude
                )
                mapView.setCenter(
                    coordinate,
                    zoomLevel: FoodienodMapController.followZoom,
                    animated: false
                )
            }
        }

        private func updateDestination() {
            guard let destinationSource = destinationSource else { return }
            let carID = controller.selectedCarID
            if carID == lastDestinationCarID { return }
            lastDestinationCarID = carID
            let empty = "{\"type\":\"FeatureCollection\",\"features\":[]}"
            let geojson: String
            if let destination = controller.selectedDestination {
                let name = destination.name
                    .replacingOccurrences(of: "\\", with: "\\\\")
                    .replacingOccurrences(of: "\"", with: "\\\"")
                geojson = "{\"type\":\"FeatureCollection\",\"features\":[{\"type\":\"Feature\",\"properties\":{\"name\":\"\(name)\"},\"geometry\":{\"type\":\"Point\",\"coordinates\":[\(destination.lng),\(destination.lat)]}}]}"
            } else {
                geojson = empty
            }
            if let shape = try? MLNShape(data: Data(geojson.utf8), encoding: String.Encoding.utf8.rawValue) {
                destinationSource.shape = shape
            }
        }

        @objc func handleTap(_ recognizer: UITapGestureRecognizer) {
            guard let mapView = mapView, recognizer.state == .ended else { return }
            let point = recognizer.location(in: mapView)
            let coordinate = mapView.convert(point, toCoordinateFrom: mapView)
            controller.selectNearest(
                longitude: coordinate.longitude,
                latitude: coordinate.latitude
            )
        }
    }
}

private extension UIColor {
    convenience init(hex: String) {
        let cleaned = hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        var value: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&value)
        self.init(
            red: CGFloat((value >> 16) & 0xff) / 255.0,
            green: CGFloat((value >> 8) & 0xff) / 255.0,
            blue: CGFloat(value & 0xff) / 255.0,
            alpha: 1.0
        )
    }
}

/// Draws a top-down car that points north; MapLibre rotates it by heading.
private func makeCarImage(color: UIColor, size: CGFloat, selected: Bool) -> UIImage {
    let renderer = UIGraphicsImageRenderer(size: CGSize(width: size, height: size))
    return renderer.image { _ in
        let cx = size / 2
        let cy = size / 2
        let bodyW = size * 0.46
        let bodyH = size * 0.82
        let body = CGRect(x: cx - bodyW / 2, y: cy - bodyH / 2, width: bodyW, height: bodyH)
        let radius = size * 0.2
        let path = UIBezierPath(roundedRect: body, cornerRadius: radius)
        color.setFill()
        path.fill()
        (selected ? UIColor(white: 0.08, alpha: 1) : UIColor.white).setStroke()
        path.lineWidth = selected ? 2.0 : 1.2
        path.stroke()
        UIColor(red: 16.0 / 255.0, green: 28.0 / 255.0, blue: 40.0 / 255.0, alpha: 0.78).setFill()
        let winW = bodyW * 0.64
        UIBezierPath(
            roundedRect: CGRect(x: cx - winW / 2, y: cy - bodyH * 0.22, width: winW, height: bodyH * 0.2),
            cornerRadius: radius * 0.4
        ).fill()
        UIBezierPath(
            roundedRect: CGRect(x: cx - winW / 2, y: cy + bodyH * 0.08, width: winW, height: bodyH * 0.16),
            cornerRadius: radius * 0.35
        ).fill()
        UIColor(white: 1.0, alpha: 0.25).setFill()
        UIBezierPath(
            roundedRect: CGRect(x: cx - bodyW * 0.18, y: cy - bodyH * 0.01, width: bodyW * 0.36, height: bodyH * 0.08),
            cornerRadius: radius * 0.3
        ).fill()
    }
}
#endif
