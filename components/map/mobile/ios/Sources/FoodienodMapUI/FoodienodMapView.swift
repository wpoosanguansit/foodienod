#if os(iOS)
import SwiftUI
import Bow
import FoodienodMapCore

/// Ready-to-use screen that loads the bundled contract and roads, then shows the map.
public struct FoodienodMapScreen: View {
    private let loader: Either<MapDataError, MapData>

    public init() {
        loader = MapResources.load()
    }

    public var body: some View {
        loader.fold({ error in
            AnyView(
                Text("Map data error: \(error.description)")
                    .padding()
            )
        }, { data in
            AnyView(FoodienodMapView(data: data))
        })
    }
}

/// iOS 15+ SwiftUI live car map: 1,000 cars, select, follow, pause and speed controls.
public struct FoodienodMapView: View {
    @StateObject private var controller: FoodienodMapController
    @Environment(\.scenePhase) private var scenePhase

    public init(data: MapData) {
        _controller = StateObject(wrappedValue: FoodienodMapController(data: data))
    }

    public var body: some View {
        ZStack(alignment: .bottom) {
            FoodienodMapRepresentable(controller: controller)
                .ignoresSafeArea()

            VStack(spacing: 0) {
                zoomButton("+", label: "Zoom in", identifier: "map-zoom-in") {
                    controller.requestZoom(1)
                }
                Divider().frame(width: 34)
                zoomButton("−", label: "Zoom out", identifier: "map-zoom-out") {
                    controller.requestZoom(-1)
                }
            }
            .padding(4)
            .background(
                RoundedRectangle(cornerRadius: 12)
                    .fill(Color.white.opacity(0.92))
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
            .padding(.top, 58)
            .padding(.trailing, 12)

            MapControlsView(controller: controller)
                .padding(.horizontal, 12)
                .padding(.bottom, 12)
        }
        .onAppear {
            controller.setVisible(true)
        }
        .onDisappear {
            controller.setVisible(false)
        }
        .onChange(of: scenePhase) { phase in
            controller.setVisible(phase == .active)
        }
    }

    private func zoomButton(_ title: String, label: String, identifier: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.title2.weight(.semibold))
                .frame(width: 38, height: 38)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
        .accessibilityIdentifier(identifier)
    }
}

struct MapControlsView: View {
    @ObservedObject var controller: FoodienodMapController

    var body: some View {
        HStack(spacing: 10) {
            Text(controller.selectedCarID)
                .font(.system(.caption, design: .monospaced))
                .accessibilityValue(controller.isPopupVisible ? "popup open" : "popup closed")
            Text("\(controller.carCount) cars")
                .font(.caption)

            Spacer()

            controlButton(controller.isPaused ? "Resume" : "Pause") {
                controller.togglePause()
            }
            controlButton(String(format: "%.1fx", controller.speedScale)) {
                controller.cycleSpeedScale()
            }
            controlButton(controller.isFollowing ? "Following" : "Follow") {
                controller.setFollowing(!controller.isFollowing)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(
            RoundedRectangle(cornerRadius: 12)
                .fill(Color.white.opacity(0.92))
        )
    }

    private func controlButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.caption.weight(.semibold))
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(
                    RoundedRectangle(cornerRadius: 8)
                        .fill(Color(white: 0.92))
                )
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
    }
}
#endif
