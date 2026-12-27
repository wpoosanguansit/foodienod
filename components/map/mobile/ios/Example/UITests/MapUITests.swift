import XCTest

final class MapUITests: XCTestCase {
    func testTapCarSelectsCarAndShowsPopup() {
        let app = XCUIApplication()
        app.launch()
        Thread.sleep(forTimeInterval: 8)

        let selectedLabel = app.staticTexts.matching(
            NSPredicate(format: "label BEGINSWITH 'car-'")
        ).firstMatch
        let initial = selectedLabel.exists ? selectedLabel.label : ""
        var selected = initial
        var tapped = 0

        for row in 0..<8 where selected == initial {
            for col in 0..<8 where selected == initial {
                let dx = 0.32 + CGFloat(col) * 0.05
                let dy = 0.36 + CGFloat(row) * 0.04
                app.coordinate(withNormalizedOffset: CGVector(dx: dx, dy: dy)).tap()
                tapped += 1
                Thread.sleep(forTimeInterval: 0.2)
                if selectedLabel.exists {
                    selected = selectedLabel.label
                }
            }
        }

        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.lifetime = .keepAlways
        attachment.name = "driver-popup"
        add(attachment)

        XCTAssertNotEqual(selected, initial, "Tapping a car should select it after \(tapped) taps")
    }
}
