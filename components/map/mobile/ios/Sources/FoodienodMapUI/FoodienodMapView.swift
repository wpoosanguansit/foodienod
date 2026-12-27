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

            VStack(spacing: 8) {
                DriverDetailsView(controller: controller)
                MapControlsView(controller: controller)
            }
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
}

struct DriverDetailsView: View {
    @ObservedObject var controller: FoodienodMapController

    var body: some View {
        if let driver = controller.selectedDriver {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 8) {
                    Text(driver.name)
                        .font(.subheadline.weight(.semibold))
                        .accessibilityIdentifier("map-driver-name")
                    Text(String(format: "★ %.2f", driver.rating))
                        .font(.caption.weight(.semibold))
                        .foregroundColor(Color(red: 0x6a / 255.0, green: 0x1b / 255.0, blue: 0x9a / 255.0))
                    Spacer()
                    Text("\(driver.trips) trips")
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
                Text(driver.vehicle)
                    .font(.caption)
                    .foregroundColor(.secondary)
                if let destination = driver.destination {
                    Text("Heading to \(destination.name)")
                        .font(.caption.weight(.medium))
                        .foregroundColor(Color(red: 0x4a / 255.0, green: 0x14 / 255.0, blue: 0x8c / 255.0))
                        .accessibilityIdentifier("map-destination-name")
                    Text(destination.address)
                        .font(.caption2)
                        .foregroundColor(.secondary)
                } else {
                    Text("No destination reported")
                        .font(.caption)
                        .italic()
                        .foregroundColor(.secondary)
                        .accessibilityIdentifier("map-destination-name")
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(
                RoundedRectangle(cornerRadius: 12)
                    .fill(Color.white.opacity(0.92))
            )
        }
    }
}

struct MapControlsView: View {
    @ObservedObject var controller: FoodienodMapController

    var body: some View {
        HStack(spacing: 10) {
            Text(controller.selectedCarID)
                .font(.system(.caption, design: .monospaced))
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
