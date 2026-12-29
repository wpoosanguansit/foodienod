import Foundation

/// Error returned through Bow `Either` by the USA map core.
public struct UsaError: Error, Equatable, CustomStringConvertible {
    public let message: String

    public init(_ message: String) {
        self.message = message
    }

    public var description: String { message }
}

public enum PostVisibility: String, Codable, Equatable {
    case `public`
    case zk
}

public enum PostKind: String, Codable, Equatable, CaseIterable {
    case note
    case snapshot
    case video
}

public enum DrillLevel: String, Codable, Equatable, CaseIterable {
    case country
    case state
    case city
    case address
}

public struct LatLng: Equatable {
    public let lng: Double
    public let lat: Double

    public init(lng: Double, lat: Double) {
        self.lng = lng
        self.lat = lat
    }
}

public struct StateBounds: Codable, Equatable {
    public let west: Double
    public let east: Double
    public let south: Double
    public let north: Double
}

public struct StateRegion: Codable, Equatable {
    public let code: String
    public let name: String
    public let lng: Double
    public let lat: Double
    public let bounds: StateBounds
}

public struct City: Codable, Equatable {
    public let name: String
    public let state: String
    public let lng: Double
    public let lat: Double
}

public struct Place: Codable, Equatable {
    public let id: String
    public let name: String
    public let category: String
    public let address: String
    public let city: String
    public let state: String
    public let lng: Double
    public let lat: Double
}

public struct SampleBoardPost: Codable, Equatable {
    public let id: String
    public let createdAt: Int64
    public let author: String
    public let text: String
}

public struct SampleBoardCenter: Codable, Equatable {
    public let lng: Double
    public let lat: Double
}

/// A sample board pinned on the map; people can read it and click through.
public struct SampleBoard: Codable, Equatable {
    public let id: String
    public let name: String
    public let placeId: String
    public let boardId: String
    public let center: SampleBoardCenter
    public let city: String
    public let state: String
    public let address: String
    public let posts: [SampleBoardPost]
}

public struct ProviderConfig: Codable, Equatable {
    public let map: String
    public let tiles: String
    public let styleUrl: String
    public let attribution: String
    public let geocoder: String
}

public struct ViewConfig: Codable, Equatable {
    public let fallbackCenter: [Double]
    public let fallbackZoom: Double
    public let locationZoom: Double
    public let minZoom: Double
    public let maxZoom: Double
    public let stateFitMaxZoom: Double
    public let cityZoom: Double
    public let addressZoom: Double

    public var fallbackLng: Double { fallbackCenter.count > 0 ? fallbackCenter[0] : -98.5795 }
    public var fallbackLat: Double { fallbackCenter.count > 1 ? fallbackCenter[1] : 39.8283 }
}

public struct DrillConfig: Codable, Equatable {
    public let levels: [String]
    public let levelMinZoom: [String: Double]

    public func minZoom(for level: DrillLevel) -> Double {
        switch level {
        case .country: return levelMinZoom["country"] ?? 2.5
        case .state: return levelMinZoom["state"] ?? 5
        case .city: return levelMinZoom["city"] ?? 10
        case .address: return levelMinZoom["address"] ?? 15
        }
    }
}

public struct BoardConfig: Codable, Equatable {
    public let radiusMeters: Double
    public let cellDegrees: Double
    public let maxTextLength: Int
    public let maxSnapshotBytes: Int
    public let maxVideoBytes: Int
    public let allowedImageTypes: [String]
    public let allowedVideoTypes: [String]
    public let maxPostsPerBoard: Int
    public let publicBoardListLimit: Int
}

public struct VisibilityConfig: Codable, Equatable {
    public let modes: [String]
    public let defaultMode: String

    private enum CodingKeys: String, CodingKey {
        case modes
        case defaultMode = "default"
    }
}

public struct ZkConfig: Codable, Equatable {
    public let kdf: String
    public let iterations: Int
    public let cipher: String
    public let saltBytes: Int
    public let ivBytes: Int
    public let keyBits: Int
    public let envelopeVersion: Int
}

public struct FreenetConfig: Codable, Equatable {
    public let contractKey: String
    public let gatewayUrl: String
    public let commandPath: String
    public let relayPath: String
    public let stateVersion: Int
}

public struct MailboxConfig: Codable, Equatable {
    public let priceMicros: Int64
    public let currency: String
    public let periodDays: Int
    public let trialMicros: Int64
    public let maxMailboxesPerBoard: Int
    public let maxMessagesPerMailbox: Int
    public let maxNameLength: Int
    public let maxTextLength: Int
    public let maxEnvelopeChars: Int
    public let keyAlg: String
    public let kdf: String
    public let cipher: String
    public let hkdfInfo: String
    public let envelopeVersion: Int
}

public struct PlacesConfig: Codable, Equatable {
    public let categories: [String]
    public let visibleMinZoom: Double
    public let addressSearchMinZoom: Double
}

public struct UsaContract: Codable, Equatable {
    public let version: Int
    public let name: String
    public let provider: ProviderConfig
    public let view: ViewConfig
    public let drill: DrillConfig
    public let board: BoardConfig
    public let visibility: VisibilityConfig
    public let zk: ZkConfig
    public let freenet: FreenetConfig
    public let mailbox: MailboxConfig
    public let places: PlacesConfig
}

public struct UsaData: Equatable {
    public let contract: UsaContract
    public let states: [StateRegion]
    public let cities: [City]
    public let places: [Place]
    public let sampleBoards: [SampleBoard]

    public init(
        contract: UsaContract,
        states: [StateRegion],
        cities: [City],
        places: [Place],
        sampleBoards: [SampleBoard] = []
    ) {
        self.contract = contract
        self.states = states
        self.cities = cities
        self.places = places
        self.sampleBoards = sampleBoards
    }
}

public struct DrillState: Equatable {
    public var level: DrillLevel
    public var stateCode: String
    public var stateName: String
    public var city: String
    public var address: String

    public init(
        level: DrillLevel = .country,
        stateCode: String = "",
        stateName: String = "",
        city: String = "",
        address: String = ""
    ) {
        self.level = level
        self.stateCode = stateCode
        self.stateName = stateName
        self.city = city
        self.address = address
    }
}

public struct InitialView: Equatable {
    public let centerLng: Double
    public let centerLat: Double
    public let zoom: Double
    public let source: String

    public init(centerLng: Double, centerLat: Double, zoom: Double, source: String) {
        self.centerLng = centerLng
        self.centerLat = centerLat
        self.zoom = zoom
        self.source = source
    }
}

public struct PlaceSearchResult: Equatable {
    public let label: String
    public let lng: Double
    public let lat: Double
    public let kind: String
    public let placeId: String?
    public let stateCode: String
    public let city: String
    public let address: String?

    public init(
        label: String,
        lng: Double,
        lat: Double,
        kind: String,
        placeId: String?,
        stateCode: String,
        city: String,
        address: String?
    ) {
        self.label = label
        self.lng = lng
        self.lat = lat
        self.kind = kind
        self.placeId = placeId
        self.stateCode = stateCode
        self.city = city
        self.address = address
    }
}

public struct MediaRef: Equatable {
    public let id: String
    public let mime: String
    public let size: Int

    public init(id: String, mime: String, size: Int) {
        self.id = id
        self.mime = mime
        self.size = size
    }
}

public struct ZkEnvelope: Equatable {
    public let v: Int
    public let kdf: String
    public let iterations: Int
    public let salt: String
    public let iv: String
    public let ciphertext: String

    public init(v: Int, kdf: String, iterations: Int, salt: String, iv: String, ciphertext: String) {
        self.v = v
        self.kdf = kdf
        self.iterations = iterations
        self.salt = salt
        self.iv = iv
        self.ciphertext = ciphertext
    }
}

public struct BoardPost: Equatable {
    public let id: String
    public let boardId: String
    public let createdAt: Int64
    public let author: String
    public let visibility: PostVisibility
    public let kind: PostKind?
    public let text: String
    public let media: MediaRef?
    public let envelope: ZkEnvelope?

    public init(
        id: String,
        boardId: String,
        createdAt: Int64,
        author: String,
        visibility: PostVisibility,
        kind: PostKind? = nil,
        text: String = "",
        media: MediaRef? = nil,
        envelope: ZkEnvelope? = nil
    ) {
        self.id = id
        self.boardId = boardId
        self.createdAt = createdAt
        self.author = author
        self.visibility = visibility
        self.kind = kind
        self.text = text
        self.media = media
        self.envelope = envelope
    }
}

public struct BoardState: Equatable {
    public let version: Int
    public let boardId: String
    public let updatedAt: Int64
    public let posts: [BoardPost]
    public let transport: String

    public init(version: Int, boardId: String, updatedAt: Int64, posts: [BoardPost], transport: String = "local-mirror") {
        self.version = version
        self.boardId = boardId
        self.updatedAt = updatedAt
        self.posts = posts
        self.transport = transport
    }
}

public struct PostDraft: Equatable {
    public let kind: PostKind?
    public let text: String
    public let mediaType: String?
    public let mediaSize: Int

    public init(kind: PostKind?, text: String, mediaType: String? = nil, mediaSize: Int = 0) {
        self.kind = kind
        self.text = text
        self.mediaType = mediaType
        self.mediaSize = mediaSize
    }
}

public struct PostValidation: Equatable {
    public let ok: Bool
    public let errors: [String]

    public init(ok: Bool, errors: [String]) {
        self.ok = ok
        self.errors = errors
    }
}

public struct MediaAttachment: Equatable {
    public let bytes: Data
    public let mime: String
    public let size: Int

    public init(bytes: Data, mime: String, size: Int) {
        self.bytes = bytes
        self.mime = mime
        self.size = size
    }
}

/// A personal mailbox on one board tile, paid by subscription.
public struct MailboxRecord: Codable, Equatable {
    public let id: String
    public let boardId: String
    public let name: String
    public let ownerKey: String
    public let createdAt: Int64
    public let expiresAt: Int64
    public let active: Bool
    public let messageCount: Int
}

/// Encrypted mailbox message envelope; the relay stores ciphertext only.
public struct MailboxEnvelope: Codable, Equatable {
    public let v: Int
    public let alg: String
    public let kdf: String
    public let cipher: String
    public let epk: String
    public let salt: String
    public let iv: String
    public let ciphertext: String
}

public struct MailboxMessage: Codable, Equatable {
    public let id: String
    public let mailboxId: String
    public let boardId: String
    public let createdAt: Int64
    public let envelope: MailboxEnvelope
}

public struct MailboxTopUpOption: Equatable {
    public let amountMicros: Int64
    public let label: String
    public init(amountMicros: Int64, label: String) {
        self.amountMicros = amountMicros
        self.label = label
    }
}

public struct MailboxFunding: Equatable {
    public let provider: String
    public let label: String
    public let real: Bool
    public let currency: String
    public let topUpOptions: [MailboxTopUpOption]
    public init(
        provider: String = "",
        label: String = "Demo mode — no real charge",
        real: Bool = false,
        currency: String = "USD",
        topUpOptions: [MailboxTopUpOption] = []
    ) {
        self.provider = provider
        self.label = label
        self.real = real
        self.currency = currency
        self.topUpOptions = topUpOptions
    }
}

public struct MailboxWallet: Equatable {
    public let walletId: String
    public let balanceMicros: Int64
    public let currency: String
    public let trialMicros: Int64
    public let priceMicros: Int64
    public let periodDays: Int
    public let funding: MailboxFunding
    public init(
        walletId: String,
        balanceMicros: Int64,
        currency: String,
        trialMicros: Int64,
        priceMicros: Int64,
        periodDays: Int,
        funding: MailboxFunding = MailboxFunding()
    ) {
        self.walletId = walletId
        self.balanceMicros = balanceMicros
        self.currency = currency
        self.trialMicros = trialMicros
        self.priceMicros = priceMicros
        self.periodDays = periodDays
        self.funding = funding
    }
}

public struct MailboxTopUp: Equatable {
    public let ok: Bool
    public let error: String
    public let wallet: MailboxWallet?
    public let redirectUrl: String
    public let paid: Bool
    public init(ok: Bool, error: String, wallet: MailboxWallet?, redirectUrl: String, paid: Bool) {
        self.ok = ok
        self.error = error
        self.wallet = wallet
        self.redirectUrl = redirectUrl
        self.paid = paid
    }
}

public struct MailboxAction: Equatable {
    public let ok: Bool
    public let error: String
    public let mailbox: MailboxRecord?
    public let wallet: MailboxWallet?
}
