import SwiftUI
import FoodienodUsaMapUI

/// Small host app that loads the bundled USA data and shows the map and boards.
/// Run the Foodienod relay locally (`PORT=4173 node server/index.js` in the
/// repository root) so the board can load and accept posts.
@main
struct UsaSampleApp: App {
    var body: some Scene {
        WindowGroup {
            // Set USA_SAMPLE_BOARD=sb-tartine in the launch environment to open
            // a sample board in the floating panel on launch.
            FoodienodUsaMapScreen(
                relayBaseURL: URL(string: "http://localhost:4173")!,
                initialSampleBoardID: ProcessInfo.processInfo.environment["USA_SAMPLE_BOARD"]
            )
        }
    }
}
