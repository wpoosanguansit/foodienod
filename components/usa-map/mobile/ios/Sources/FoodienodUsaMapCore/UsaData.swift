import Foundation
import Bow

/// Loads the bundled contract, states/cities, and places into the core models.
public enum UsaResources {
    public static func load() -> Either<UsaError, UsaData> {
        load(bundle: .module)
    }

    public static func load(bundle: Bundle) -> Either<UsaError, UsaData> {
        guard let contractURL = resourceURL(named: "contract", bundle: bundle) else {
            return Either.left(UsaError("Missing bundled contract.json"))
        }
        guard let regionsURL = resourceURL(named: "regions", bundle: bundle) else {
            return Either.left(UsaError("Missing bundled regions.json"))
        }
        guard let placesURL = resourceURL(named: "places", bundle: bundle) else {
            return Either.left(UsaError("Missing bundled places.json"))
        }
        return parse(
            contractData: (try? Data(contentsOf: contractURL)) ?? Data(),
            regionsData: (try? Data(contentsOf: regionsURL)) ?? Data(),
            placesData: (try? Data(contentsOf: placesURL)) ?? Data()
        )
    }

    public static func parse(contractData: Data, regionsData: Data, placesData: Data) -> Either<UsaError, UsaData> {
        do {
            let decoder = JSONDecoder()
            let contract = try decoder.decode(UsaContract.self, from: contractData)
            let regions = try decoder.decode(RegionsFile.self, from: regionsData)
            let placesFile = try decoder.decode(PlacesFile.self, from: placesData)
            return Either.right(
                UsaData(
                    contract: contract,
                    states: regions.states,
                    cities: regions.cities ?? [],
                    places: placesFile.places
                )
            )
        } catch {
            return Either.left(UsaError("USA data is not valid JSON: \(error.localizedDescription)"))
        }
    }

    private static func resourceURL(named name: String, bundle: Bundle) -> URL? {
        if let url = bundle.url(forResource: name, withExtension: "json") {
            return url
        }
        return bundle.url(forResource: name, withExtension: "json", subdirectory: "Resources")
    }
}

struct RegionsFile: Codable {
    let states: [StateRegion]
    let cities: [City]?
}

struct PlacesFile: Codable {
    let places: [Place]
}
