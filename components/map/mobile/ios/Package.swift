// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "FoodienodMap",
    platforms: [
        .iOS(.v15),
        .macOS(.v12)
    ],
    products: [
        .library(
            name: "FoodienodMap",
            targets: ["FoodienodMapCore", "FoodienodMapUI"]
        ),
        .library(
            name: "FoodienodMapCore",
            targets: ["FoodienodMapCore"]
        ),
        .library(
            name: "FoodienodMapUI",
            targets: ["FoodienodMapUI"]
        )
    ],
    dependencies: [
        .package(url: "https://github.com/bow-swift/bow.git", exact: "0.8.0"),
        .package(url: "https://github.com/maplibre/maplibre-gl-native-distribution.git", from: "6.0.0")
    ],
    targets: [
        .target(
            name: "FoodienodMapCore",
            dependencies: [
                .product(name: "Bow", package: "bow")
            ],
            path: "Sources/FoodienodMapCore",
            resources: [
                .copy("Resources/contract.json"),
                .copy("Resources/roads.json"),
                .copy("Resources/drivers.json")
            ]
        ),
        .target(
            name: "FoodienodMapUI",
            dependencies: [
                "FoodienodMapCore",
                .product(name: "MapLibre", package: "maplibre-gl-native-distribution")
            ],
            path: "Sources/FoodienodMapUI"
        ),
        .testTarget(
            name: "FoodienodMapCoreTests",
            dependencies: [
                "FoodienodMapCore",
                .product(name: "Bow", package: "bow")
            ],
            path: "Tests/FoodienodMapCoreTests"
        )
    ]
)
