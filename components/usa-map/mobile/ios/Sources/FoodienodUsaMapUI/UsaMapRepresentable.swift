#if os(iOS)
import SwiftUI
import UIKit
import CoreLocation
import MapLibre
import FoodienodUsaMapCore

private let placesSourceID = "usa-places"
private let userSourceID = "usa-user"
private let boardSourceID = "usa-board"
private let sampleSourceID = "usa-sample-boards"
private let sampleViewSourceID = "usa-sample-view"

private func mapColor(_ hex: String) -> UIColor {
    var value: UInt64 = 0
    let cleaned = hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
    Scanner(string: cleaned).scanHexInt64(&value)
    return UIColor(
        red: CGFloat((value >> 16) & 0xff) / 255.0,
        green: CGFloat((value >> 8) & 0xff) / 255.0,
        blue: CGFloat(value & 0xff) / 255.0,
        alpha: 1.0
    )
}

private func placesGeoJSON(_ data: UsaData) -> String {
    var features: [[String: Any]] = []
    for place in data.places {
        features.append([
            "type": "Feature",
            "properties": ["id": place.id, "name": place.name, "category": place.category, "kind": "place"],
            "geometry": ["type": "Point", "coordinates": [place.lng, place.lat]]
        ])
    }
    let root: [String: Any] = ["type": "FeatureCollection", "features": features]
    guard let data = try? JSONSerialization.data(withJSONObject: root, options: []),
          let json = String(data: data, encoding: .utf8) else {
        return "{\"type\":\"FeatureCollection\",\"features\":[]}"
    }
    return json
}

private func sampleBoardsGeoJSON(_ data: UsaData) -> String {
    var features: [[String: Any]] = []
    for board in data.sampleBoards {
        features.append([
            "type": "Feature",
            "properties": ["id": board.id, "name": board.name, "kind": "sample-board"],
            "geometry": ["type": "Point", "coordinates": [board.center.lng, board.center.lat]]
        ])
    }
    let root: [String: Any] = ["type": "FeatureCollection", "features": features]
    guard let data = try? JSONSerialization.data(withJSONObject: root, options: []),
          let json = String(data: data, encoding: .utf8) else {
        return "{\"type\":\"FeatureCollection\",\"features\":[]}"
    }
    return json
}

private func pointGeoJSON(lng: Double?, lat: Double?, kind: String) -> String {
    var features: [[String: Any]] = []
    if let lng = lng, let lat = lat {
        features.append([
            "type": "Feature",
            "properties": ["kind": kind],
            "geometry": ["type": "Point", "coordinates": [lng, lat]]
        ])
    }
    let root: [String: Any] = ["type": "FeatureCollection", "features": features]
    guard let data = try? JSONSerialization.data(withJSONObject: root, options: []),
          let json = String(data: data, encoding: .utf8) else {
        return "{\"type\":\"FeatureCollection\",\"features\":[]}"
    }
    return json
}

private func shape(from json: String) -> MLNShape? {
    try? MLNShape(data: Data(json.utf8), encoding: String.Encoding.utf8.rawValue)
}

/// SwiftUI wrapper around `MLNMapView` with restaurant pins, the user marker,
/// and the current-location board cell marker.
struct UsaMapRepresentable: UIViewRepresentable {
    @ObservedObject var controller: UsaMapController

    func makeCoordinator() -> Coordinator {
        Coordinator(controller: controller)
    }

    func makeUIView(context: Context) -> MLNMapView {
        let contract = controller.contract
        let styleURL = URL(string: contract.provider.styleUrl)
        let mapView = MLNMapView(frame: .zero, styleURL: styleURL)
        mapView.delegate = context.coordinator
        mapView.minimumZoomLevel = contract.view.minZoom
        mapView.maximumZoomLevel = contract.view.maxZoom
        mapView.autoresizingMask = [.flexibleWidth, .flexibleHeight]

        let initial = UsaRules.initialView(location: controller.userLocation, contract: contract)
        mapView.setCenter(
            CLLocationCoordinate2D(latitude: initial.centerLat, longitude: initial.centerLng),
            zoomLevel: initial.zoom,
            animated: false
        )

        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleTap(_:)))
        tap.delegate = context.coordinator
        tap.cancelsTouchesInView = false
        mapView.addGestureRecognizer(tap)

        context.coordinator.attach(to: mapView)
        return mapView
    }

    func updateUIView(_ uiView: MLNMapView, context: Context) {
        context.coordinator.applyCameraIfNeeded(uiView)
        context.coordinator.render()
    }

    static func dismantleUIView(_ uiView: MLNMapView, coordinator: Coordinator) {
        coordinator.detach()
    }

    final class Coordinator: NSObject, MLNMapViewDelegate, UIGestureRecognizerDelegate {
        private let controller: UsaMapController
        private weak var mapView: MLNMapView?
        private var placesSource: MLNShapeSource?
        private var userSource: MLNShapeSource?
        private var boardSource: MLNShapeSource?
        private var sampleViewSource: MLNShapeSource?
        private var lastCameraCommandID = 0

        init(controller: UsaMapController) {
            self.controller = controller
        }

        /// Let the tap recognizer work together with MapLibre's own map gestures.
        func gestureRecognizer(
            _ gestureRecognizer: UIGestureRecognizer,
            shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
        ) -> Bool {
            true
        }

        func attach(to mapView: MLNMapView) {
            self.mapView = mapView
            controller.onRender = { [weak self] in
                self?.render()
            }
        }

        func detach() {
            controller.onRender = nil
            mapView?.delegate = nil
            placesSource = nil
            userSource = nil
            boardSource = nil
            sampleViewSource = nil
            mapView = nil
        }

        func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
            guard placesSource == nil else { return }
            let empty = "{\"type\":\"FeatureCollection\",\"features\":[]}"
            guard let placesShape = shape(from: placesGeoJSON(controller.data)),
                  let sampleShape = shape(from: sampleBoardsGeoJSON(controller.data)),
                  let emptyShape = shape(from: empty) else { return }

            // Sample boards draw as a teal halo under each orange restaurant pin.
            let samples = MLNShapeSource(identifier: sampleSourceID, shape: sampleShape, options: nil)
            style.addSource(samples)
            let samplesLayer = MLNCircleStyleLayer(identifier: "usa-sample-boards-layer", source: samples)
            samplesLayer.circleRadius = NSExpression(forConstantValue: NSNumber(value: 16.0))
            samplesLayer.circleColor = NSExpression(forConstantValue: mapColor("#0d9488"))
            samplesLayer.circleStrokeWidth = NSExpression(forConstantValue: NSNumber(value: 2.0))
            samplesLayer.circleStrokeColor = NSExpression(forConstantValue: UIColor.white)
            style.addLayer(samplesLayer)

            let places = MLNShapeSource(identifier: placesSourceID, shape: placesShape, options: nil)
            style.addSource(places)
            let placesLayer = MLNCircleStyleLayer(identifier: "usa-places-layer", source: places)
            placesLayer.circleRadius = NSExpression(forConstantValue: NSNumber(value: 7.0))
            placesLayer.circleColor = NSExpression(forConstantValue: mapColor("#c2410c"))
            placesLayer.circleStrokeWidth = NSExpression(forConstantValue: NSNumber(value: 2.0))
            placesLayer.circleStrokeColor = NSExpression(forConstantValue: UIColor.white)
            style.addLayer(placesLayer)
            placesSource = places

            let user = MLNShapeSource(identifier: userSourceID, shape: emptyShape, options: nil)
            style.addSource(user)
            let userLayer = MLNCircleStyleLayer(identifier: "usa-user-layer", source: user)
            userLayer.circleRadius = NSExpression(forConstantValue: NSNumber(value: 9.0))
            userLayer.circleColor = NSExpression(forConstantValue: mapColor("#2563eb"))
            userLayer.circleStrokeWidth = NSExpression(forConstantValue: NSNumber(value: 3.0))
            userLayer.circleStrokeColor = NSExpression(forConstantValue: UIColor.white)
            style.addLayer(userLayer)
            userSource = user

            let board = MLNShapeSource(identifier: boardSourceID, shape: emptyShape, options: nil)
            style.addSource(board)
            let boardLayer = MLNCircleStyleLayer(identifier: "usa-board-layer", source: board)
            boardLayer.circleRadius = NSExpression(forConstantValue: NSNumber(value: 13.0))
            boardLayer.circleColor = NSExpression(forConstantValue: mapColor("#16a34a"))
            boardLayer.circleStrokeWidth = NSExpression(forConstantValue: NSNumber(value: 2.0))
            boardLayer.circleStrokeColor = NSExpression(forConstantValue: UIColor.white)
            style.addLayer(boardLayer)
            boardSource = board

            let sampleView = MLNShapeSource(identifier: sampleViewSourceID, shape: emptyShape, options: nil)
            style.addSource(sampleView)
            let sampleViewLayer = MLNCircleStyleLayer(identifier: "usa-sample-view-layer", source: sampleView)
            sampleViewLayer.circleRadius = NSExpression(forConstantValue: NSNumber(value: 22.0))
            sampleViewLayer.circleColor = NSExpression(forConstantValue: mapColor("#0d9488"))
            sampleViewLayer.circleOpacity = NSExpression(forConstantValue: NSNumber(value: 0.22))
            sampleViewLayer.circleStrokeWidth = NSExpression(forConstantValue: NSNumber(value: 3.0))
            sampleViewLayer.circleStrokeColor = NSExpression(forConstantValue: mapColor("#0d9488"))
            style.addLayer(sampleViewLayer)
            sampleViewSource = sampleView

            render()
        }

        func applyCameraIfNeeded(_ mapView: MLNMapView) {
            guard let command = controller.cameraCommand, command.id != lastCameraCommandID else { return }
            lastCameraCommandID = command.id
            mapView.setCenter(
                CLLocationCoordinate2D(latitude: command.lat, longitude: command.lng),
                zoomLevel: command.zoom,
                animated: true
            )
        }

        func render() {
            guard let userSource = userSource, let boardSource = boardSource else { return }
            let user = controller.userLocation
            if let userShape = shape(from: pointGeoJSON(lng: user?.lng, lat: user?.lat, kind: "user")) {
                userSource.shape = userShape
            }
            let center = controller.boardCenter
            if let boardShape = shape(from: pointGeoJSON(lng: center?.lng, lat: center?.lat, kind: "board")) {
                boardSource.shape = boardShape
            }
            if let sampleViewSource = sampleViewSource {
                let viewed = controller.viewedSample?.center
                if let viewedShape = shape(from: pointGeoJSON(lng: viewed?.lng, lat: viewed?.lat, kind: "sample-view")) {
                    sampleViewSource.shape = viewedShape
                }
            }
        }

        func mapView(_ mapView: MLNMapView, regionDidChangeAnimated animated: Bool) {
            controller.onCameraIdle(mapView.zoomLevel)
        }

        @objc func handleTap(_ recognizer: UITapGestureRecognizer) {
            guard let mapView = mapView, recognizer.state == .ended else { return }
            let point = recognizer.location(in: mapView)
            let coordinate = mapView.convert(point, toCoordinateFrom: mapView)
            controller.onMapTap(lng: coordinate.longitude, lat: coordinate.latitude)
        }
    }
}
#endif
