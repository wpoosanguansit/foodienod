import SwiftUI
import FoodienodUsaMapUI

/// Small host app that loads the bundled USA data and shows the map and boards.
/// Run the Foodienod relay locally (`PORT=4173 node server/index.js` in the
/// repository root) so the board can load and accept posts.
@main
struct UsaSampleApp: App {
    var body: some Scene {
        WindowGroup {
            FoodienodUsaMapScreen(relayBaseURL: URL(string: "http://localhost:4173")!)
        }
    }
}
