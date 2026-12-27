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

        // Tap cars again until the popup closes; a tap on the selected car
        // toggles its popup, while a tap on another car opens that car's popup.
        var closed = false
        for row in 0..<8 where !closed {
            for col in 0..<8 where !closed {
                let dx = 0.32 + CGFloat(col) * 0.05
                let dy = 0.36 + CGFloat(row) * 0.04
                app.coordinate(withNormalizedOffset: CGVector(dx: dx, dy: dy)).tap()
                Thread.sleep(forTimeInterval: 0.2)
                if selectedLabel.exists, (selectedLabel.value as? String) == "popup closed" {
                    closed = true
                }
            }
        }
        let closedShot = XCTAttachment(screenshot: app.screenshot())
        closedShot.lifetime = .keepAlways
        closedShot.name = "driver-popup-closed"
        add(closedShot)
        XCTAssertTrue(closed, "Tapping the selected car again should close its popup")

        // Open a popup again and let it fade out over 5 s without any tap.
        var openId = ""
        for row in 0..<8 where openId.isEmpty {
            for col in 0..<8 where openId.isEmpty {
                let dx = 0.32 + CGFloat(col) * 0.05
                let dy = 0.36 + CGFloat(row) * 0.04
                app.coordinate(withNormalizedOffset: CGVector(dx: dx, dy: dy)).tap()
                Thread.sleep(forTimeInterval: 0.2)
                if selectedLabel.exists, (selectedLabel.value as? String) == "popup open" {
                    openId = selectedLabel.label
                }
            }
        }
        XCTAssertFalse(openId.isEmpty, "Tapping a car should open its popup")
        Thread.sleep(forTimeInterval: 6.0)
        XCTAssertEqual(selectedLabel.value as? String, "popup closed", "An untouched popup should fade out in 5 s")
        XCTAssertEqual(selectedLabel.label, openId, "The car stays selected after its popup fades")
        let fadedShot = XCTAttachment(screenshot: app.screenshot())
        fadedShot.lifetime = .keepAlways
        fadedShot.name = "driver-popup-auto-faded"
        add(fadedShot)
    }
}
