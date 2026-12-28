// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "FoodienodUsaMap",
    platforms: [
        .iOS(.v15),
        .macOS(.v12)
    ],
    products: [
        .library(
            name: "FoodienodUsaMap",
            targets: ["FoodienodUsaMapCore", "FoodienodUsaMapUI"]
        ),
        .library(
            name: "FoodienodUsaMapCore",
            targets: ["FoodienodUsaMapCore"]
        ),
        .library(
            name: "FoodienodUsaMapUI",
            targets: ["FoodienodUsaMapUI"]
        )
    ],
    dependencies: [
        .package(url: "https://github.com/bow-swift/bow.git", exact: "0.8.0"),
        .package(url: "https://github.com/maplibre/maplibre-gl-native-distribution.git", from: "6.0.0")
    ],
    targets: [
        .target(
            name: "FoodienodUsaMapCore",
            dependencies: [
                .product(name: "Bow", package: "bow")
            ],
            path: "Sources/FoodienodUsaMapCore",
            resources: [
                .copy("Resources/contract.json"),
                .copy("Resources/regions.json"),
                .copy("Resources/places.json"),
                .copy("Resources/boards.json")
            ]
        ),
        .target(
            name: "FoodienodUsaMapUI",
            dependencies: [
                "FoodienodUsaMapCore",
                .product(name: "MapLibre", package: "maplibre-gl-native-distribution")
            ],
            path: "Sources/FoodienodUsaMapUI"
        ),
        .testTarget(
            name: "FoodienodUsaMapCoreTests",
            dependencies: [
                "FoodienodUsaMapCore",
                .product(name: "Bow", package: "bow")
            ],
            path: "Tests/FoodienodUsaMapCoreTests"
        )
    ]
)
