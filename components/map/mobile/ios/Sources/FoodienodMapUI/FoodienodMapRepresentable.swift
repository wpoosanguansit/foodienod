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
        private var layer: MLNCircleStyleLayer?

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
            layer = nil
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
            let layer = MLNCircleStyleLayer(identifier: "foodienod-cars-layer", source: source)

            layer.circleColor = NSExpression(forKeyPath: "color")
            layer.circleRadius = NSExpression(forKeyPath: "radius")
            layer.circleStrokeColor = NSExpression(forConstantValue: UIColor.white)
            layer.circleStrokeWidth = NSExpression(
                forConstantValue: NSNumber(value: controller.contract.rendering.strokeWidthPx)
            )

            style.addSource(source)
            style.addLayer(layer)
            self.source = source
            self.layer = layer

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
#endif
