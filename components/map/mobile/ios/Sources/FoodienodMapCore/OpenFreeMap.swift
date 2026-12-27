import Foundation

/// OpenFreeMap style constants shared by every Foodienod live-car map.
public enum OpenFreeMap {
    /// Public OpenFreeMap Liberty style URL.
    public static let styleURLString = "https://tiles.openfreemap.org/styles/liberty"
    /// Same URL as a `URL` value.
    public static let styleURL = URL(string: "https://tiles.openfreemap.org/styles/liberty")!
    /// Required attribution text.
    public static let attribution = "OpenFreeMap © OpenMapTiles Data from OpenStreetMap"
}
