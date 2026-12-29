#if os(iOS)
import SwiftUI
import UIKit
import CoreLocation
import MapLibre
import FoodienodUsaMapCore

private let placesSourceID = "usa-places"
private let userSourceID = "usa-user"
private let boardPinsSourceID = "usa-board-pins"
private let sampleViewSourceID = "usa-sample-view"
private let pinIconPrefix = "usa-board-pin-"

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

private func boardPinIconName(kind: String, count: Int) -> String {
    pinIconPrefix + kind + "-" + UsaRules.recentMessageBadge(count)
}

/// Draws the message-board pin icon with the recent-message badge, like the web canvas.
private func boardPinImage(kind: String, count: Int) -> UIImage {
    let size = CGSize(width: 44, height: 44)
    let fill = kind == "location"
        ? UIColor(red: 0.96, green: 0.62, blue: 0.04, alpha: 1)
        : UIColor(red: 0.05, green: 0.58, blue: 0.53, alpha: 1)
    let renderer = UIGraphicsImageRenderer(size: size)
    return renderer.image { context in
        let cg = context.cgContext
        let body = CGRect(x: 3, y: 4, width: 34, height: 23)
        let bodyPath = UIBezierPath(roundedRect: body, cornerRadius: 6)
        fill.setFill()
        bodyPath.fill()
        UIColor.white.setStroke()
        bodyPath.lineWidth = 2.2
        bodyPath.stroke()
        let tail = UIBezierPath()
        tail.move(to: CGPoint(x: 10, y: 26))
        tail.addLine(to: CGPoint(x: 9, y: 37))
        tail.addLine(to: CGPoint(x: 20, y: 26))
        tail.close()
        fill.setFill()
        tail.fill()
        UIColor.white.setStroke()
        tail.lineWidth = 2
        tail.stroke()
        UIColor.white.setStroke()
        for y in [10.0, 15.0, 20.0] {
            let line = UIBezierPath()
            line.move(to: CGPoint(x: 9, y: y))
            line.addLine(to: CGPoint(x: 30, y: y))
            line.lineWidth = 2
            line.lineCapStyle = .round
            line.stroke()
        }
        let badge = UsaRules.recentMessageBadge(count)
        if badge != "0" {
            let width: CGFloat = badge.count == 1 ? 16 : 10 + CGFloat(badge.count) * 5.6
            let rect = CGRect(x: size.width - width - 2, y: 1, width: width, height: 16)
            let badgePath = UIBezierPath(roundedRect: rect, cornerRadius: 8)
            UIColor(red: 0.86, green: 0.15, blue: 0.15, alpha: 1).setFill()
            badgePath.fill()
            UIColor.white.setStroke()
            badgePath.lineWidth = 1.6
            badgePath.stroke()
            let attrs: [NSAttributedString.Key: Any] = [
                .font: UIFont.boldSystemFont(ofSize: 10),
                .foregroundColor: UIColor.white
            ]
            let text = badge as NSString
            let textSize = text.size(withAttributes: attrs)
            text.draw(
                at: CGPoint(x: rect.midX - textSize.width / 2, y: rect.midY - textSize.height / 2),
                withAttributes: attrs
            )
        }
        _ = cg
    }
}

/// Message-board pin features: six sample boards and the user's board, each
/// with its recent-message count and the icon name to draw.
private func boardPinsGeoJSON(_ controller: UsaMapController) -> (json: String, icons: [(name: String, kind: String, count: Int)]) {
    var features: [[String: Any]] = []
    var icons: [(name: String, kind: String, count: Int)] = []
    func add(id: String, boardId: String, kind: String, name: String, lng: Double, lat: Double, count: Int) {
        let icon = boardPinIconName(kind: kind, count: count)
        icons.append((icon, kind, count))
        features.append([
            "type": "Feature",
            "properties": [
                "id": id,
                "boardId": boardId,
                "kind": kind,
                "name": name,
                "count": count,
                "icon": icon
            ],
            "geometry": ["type": "Point", "coordinates": [lng, lat]]
        ])
    }
    for board in controller.data.sampleBoards {
        let viewedCount = controller.viewedBoard?.id == board.id ? controller.viewedPosts.count : 0
        let count = viewedCount > 0 ? viewedCount : UsaRules.sampleBoardPosts(board).count
        add(id: board.id, boardId: board.boardId, kind: "sample", name: board.name, lng: board.center.lng, lat: board.center.lat, count: count)
    }
    if let center = controller.boardCenter, !controller.boardId.isEmpty {
        add(id: "own", boardId: controller.boardId, kind: "location", name: "Your location board", lng: center.lng, lat: center.lat, count: controller.posts.count)
    }
    let root: [String: Any] = ["type": "FeatureCollection", "features": features]
    guard let data = try? JSONSerialization.data(withJSONObject: root, options: []),
          let json = String(data: data, encoding: .utf8) else {
        return ("{\"type\":\"FeatureCollection\",\"features\":[]}", icons)
    }
    return (json, icons)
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
        private var pinsSource: MLNShapeSource?
        private var sampleViewSource: MLNShapeSource?
        private var pinImages = Set<String>()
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
            pinsSource = nil
            sampleViewSource = nil
            mapView = nil
        }

        func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
            guard placesSource == nil else { return }
            let empty = "{\"type\":\"FeatureCollection\",\"features\":[]}"
            guard let placesShape = shape(from: placesGeoJSON(controller.data)),
                  let emptyShape = shape(from: empty) else { return }

            let places = MLNShapeSource(identifier: placesSourceID, shape: placesShape, options: nil)
            style.addSource(places)
            let placesLayer = MLNCircleStyleLayer(identifier: "usa-places-layer", source: places)
            placesLayer.circleRadius = NSExpression(forConstantValue: NSNumber(value: 7.0))
            placesLayer.circleColor = NSExpression(forConstantValue: mapColor("#c2410c"))
            placesLayer.circleStrokeWidth = NSExpression(forConstantValue: NSNumber(value: 2.0))
            placesLayer.circleStrokeColor = NSExpression(forConstantValue: UIColor.white)
            style.addLayer(placesLayer)
            placesSource = places

            // Message-board pins for sample boards and the user's board, clustered
            // when close together at low zoom. Each pin shows its recent-message count.
            let clusterOptions: [MLNShapeSourceOption: Any] = [
                .clustered: true,
                .clusterRadius: UsaRules.boardPinClusterRadius,
                .maximumZoomLevelForClustering: UsaRules.boardPinClusterMaxZoom
            ]
            let pins = MLNShapeSource(identifier: boardPinsSourceID, shape: emptyShape, options: clusterOptions)
            style.addSource(pins)
            let clusterFilter = NSPredicate(format: "point_count != nil")
            let clustersLayer = MLNCircleStyleLayer(identifier: "usa-board-clusters-layer", source: pins)
            clustersLayer.predicate = clusterFilter
            clustersLayer.circleRadius = NSExpression(forConstantValue: NSNumber(value: 22.0))
            clustersLayer.circleColor = NSExpression(forConstantValue: mapColor("#0f766e"))
            clustersLayer.circleOpacity = NSExpression(forConstantValue: NSNumber(value: 0.95))
            clustersLayer.circleStrokeWidth = NSExpression(forConstantValue: NSNumber(value: 2.5))
            clustersLayer.circleStrokeColor = NSExpression(forConstantValue: UIColor.white)
            style.addLayer(clustersLayer)
            let clusterText = MLNSymbolStyleLayer(identifier: "usa-board-clusters-text", source: pins)
            clusterText.predicate = clusterFilter
            clusterText.text = NSExpression(forKeyPath: "point_count_abbreviated")
            clusterText.textFontNames = NSExpression(forConstantValue: ["Noto Sans Regular"])
            clusterText.textFontSize = NSExpression(forConstantValue: NSNumber(value: 13.0))
            clusterText.textColor = NSExpression(forConstantValue: UIColor.white)
            clusterText.textAllowsOverlap = NSExpression(forConstantValue: true)
            clusterText.textIgnoresPlacement = NSExpression(forConstantValue: true)
            style.addLayer(clusterText)
            let pinsLayer = MLNSymbolStyleLayer(identifier: "usa-board-pins-layer", source: pins)
            pinsLayer.predicate = NSPredicate(format: "point_count == nil")
            pinsLayer.iconImageName = NSExpression(forKeyPath: "icon")
            pinsLayer.iconAllowsOverlap = NSExpression(forConstantValue: true)
            pinsLayer.iconIgnoresPlacement = NSExpression(forConstantValue: true)
            style.addLayer(pinsLayer)
            pinsSource = pins

            let user = MLNShapeSource(identifier: userSourceID, shape: emptyShape, options: nil)
            style.addSource(user)
            let userLayer = MLNCircleStyleLayer(identifier: "usa-user-layer", source: user)
            userLayer.circleRadius = NSExpression(forConstantValue: NSNumber(value: 9.0))
            userLayer.circleColor = NSExpression(forConstantValue: mapColor("#2563eb"))
            userLayer.circleStrokeWidth = NSExpression(forConstantValue: NSNumber(value: 3.0))
            userLayer.circleStrokeColor = NSExpression(forConstantValue: UIColor.white)
            style.addLayer(userLayer)
            userSource = user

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
            guard let userSource = userSource, let pinsSource = pinsSource else { return }
            let user = controller.userLocation
            if let userShape = shape(from: pointGeoJSON(lng: user?.lng, lat: user?.lat, kind: "user")) {
                userSource.shape = userShape
            }
            let pins = boardPinsGeoJSON(controller)
            if let style = mapView?.style {
                for icon in pins.icons where !pinImages.contains(icon.name) {
                    style.setImage(boardPinImage(kind: icon.kind, count: icon.count), forName: icon.name)
                    pinImages.insert(icon.name)
                }
            }
            if let pinShape = shape(from: pins.json) {
                pinsSource.shape = pinShape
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
            let layers: Set<String> = ["usa-board-clusters-layer", "usa-board-clusters-text", "usa-board-pins-layer"]
            let features = mapView.visibleFeatures(at: point, styleLayerIdentifiers: layers)
            if let cluster = features.first(where: { $0.attributes["point_count"] != nil }) {
                mapView.setCenter(cluster.coordinate, zoomLevel: min(mapView.zoomLevel + 2, 16), animated: true)
                return
            }
            if let pin = features.first(where: {
                ($0.attributes["kind"] as? String) != nil && ($0.attributes["id"] as? String) != nil
            }) {
                let kind = pin.attributes["kind"] as? String
                let id = pin.attributes["id"] as? String ?? ""
                if kind == "sample" {
                    controller.selectSampleBoard(id)
                } else if kind == "location" {
                    controller.openOwnBoard()
                }
                return
            }
            let coordinate = mapView.convert(point, toCoordinateFrom: mapView)
            controller.onMapTap(lng: coordinate.longitude, lat: coordinate.latitude)
        }
    }
}
#endif
