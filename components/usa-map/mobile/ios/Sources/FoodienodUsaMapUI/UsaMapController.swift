#if os(iOS)
import Foundation
import Combine
import CoreLocation
import Security
import Bow
import FoodienodUsaMapCore

/// One camera move for the map view to apply.
public struct UsaCameraCommand: Equatable {
    public let id: Int
    public let lng: Double
    public let lat: Double
    public let zoom: Double
}

/// A sealed post opened on the device with the board passphrase.
public struct UsaOpenedPost: Equatable {
    public let text: String
    public let mediaBytes: Data?
    public let mediaMime: String
    public let kind: PostKind
}

/// A decrypted mailbox message opened on the owner's device.
public struct UsaOpenedMailboxMessage: Equatable {
    public let text: String
    public let kind: String
    public let mediaBytes: Data?
    public let mediaMime: String
}

private struct StoredMailboxIdentity: Codable {
    let privateKeyRaw: String
    let publicKey: String
    let renewToken: String
}

/// Owns the USA map state: current location, drill-down, board posts, search,
/// and the public/zero-knowledge composer. Blocking network and crypto work
/// runs off the main thread; failures resolve to Bow `Either` and become status text.
public final class UsaMapController: NSObject, ObservableObject, CLLocationManagerDelegate {
    public let data: UsaData
    public let transport: FreenetTransport
    private let locationManager = CLLocationManager()
    private var pendingLocationRequest = false

    @Published public private(set) var drill = DrillState()
    @Published public private(set) var userLocation: LatLng?
    @Published public private(set) var boardId = ""
    @Published public private(set) var boardCenter: LatLng?
    @Published public private(set) var posts: [BoardPost] = []
    @Published public var notice = "Showing the USA. Allow location to post to the board where you are."
    /// Counter bumped when a board should pop open in the panel.
    @Published public private(set) var panelRequest = 0
    /// One-line message for the quick Leave a message box.
    @Published public var quickText = ""
    @Published public var query = ""
    @Published public private(set) var results: [PlaceSearchResult] = []
    @Published public private(set) var chosen: PlaceSearchResult?
    @Published public var status = ""
    @Published public var draftKind: PostKind = .note
    @Published public var draftText = ""
    @Published public var draftVisibility: PostVisibility = .public
    @Published public var draftPassphrase = ""
    @Published public var draftMedia: MediaAttachment?
    @Published public var openPassphrase = ""
    @Published public private(set) var opened: [String: UsaOpenedPost] = [:]
    @Published public private(set) var viewedBoard: SampleBoard?
    @Published public private(set) var viewedPosts: [BoardPost] = []
    @Published public private(set) var cameraCommand: UsaCameraCommand?
    @Published public private(set) var openingPostId = ""
    @Published public private(set) var posting = false
    // Personal mailboxes (P-070)
    @Published public private(set) var panelTab = "board"
    @Published public private(set) var mailboxes: [MailboxRecord] = []
    @Published public private(set) var openedMailbox: MailboxRecord?
    @Published public private(set) var mailboxMessages: [MailboxMessage] = []
    @Published public private(set) var openedMailboxMessages: [String: UsaOpenedMailboxMessage] = [:]
    @Published public private(set) var mailboxWallet: MailboxWallet?
    @Published public var mailboxStatus = ""
    @Published public var mailboxName = ""
    @Published public var mailboxText = ""
    @Published public var mailboxMedia: MediaAttachment?
    @Published public private(set) var mailboxPosting = false
    private var cameraCounter = 0
    private static let mailboxIdentityKey = "foodienod.usa.mailbox.identity.v1"
    private static let mailboxWalletKey = "foodienod.usa.mailbox.wallet.v1"

    /// Called after board or marker state changes so the map can redraw.
    public var onRender: (() -> Void)?

    public var contract: UsaContract { data.contract }

    public init(
        data: UsaData,
        relayBaseURL: URL = URL(string: "http://127.0.0.1:4173")!,
        transport: FreenetTransport? = nil
    ) {
        self.data = data
        self.transport = transport ?? RelayFreenetTransport(baseURL: relayBaseURL, contract: data.contract)
        super.init()
        locationManager.delegate = self
        locationManager.desiredAccuracy = kCLLocationAccuracyBest
    }

    private func errorOf<B>(_ either: Either<UsaError, B>) -> UsaError? {
        either.fold({ $0 }, { _ -> UsaError? in nil })
    }

    private func valueOf<B>(_ either: Either<UsaError, B>) -> B? {
        either.fold({ _ -> B? in nil }, { $0 })
    }

    private func optionalOf<A>(_ option: Option<A>) -> A? {
        option.fold({ () -> A? in nil }, { $0 })
    }

    public var canPost: Bool {
        guard let user = userLocation, let center = boardCenter else { return false }
        return UsaRules.canPostToBoard(user: user, boardCenter: center, radiusMeters: contract.board.radiusMeters)
    }

    public var boardRule: String {
        guard let user = userLocation, let center = boardCenter else {
            return "Allow location to post to the board where you are."
        }
        let meters = Int(UsaRules.haversineMeters(user, center).rounded())
        if UsaRules.canPostToBoard(user: user, boardCenter: center, radiusMeters: contract.board.radiusMeters) {
            return "You are \(meters) m from this board’s center. You can post here."
        }
        return "You are \(meters) m from this board’s center. Posts are allowed within \(Int(contract.board.radiusMeters)) m."
    }

    public var mailboxTransport: MailboxTransport? { transport as? MailboxTransport }

    /// The board tile whose mailboxes the Mailboxes tab shows.
    public var mailboxTargetBoard: String { viewedSample?.boardId ?? boardId }

    /// True when the user can leave a mailbox message on the viewed tile.
    public var mailboxInRange: Bool {
        guard let user = userLocation,
              let center = UsaRules.mailboxBoardCenter(boardId: mailboxTargetBoard, cellDegrees: contract.board.cellDegrees) else {
            return false
        }
        return UsaRules.canPostToBoard(user: user, boardCenter: center, radiusMeters: contract.board.radiusMeters)
    }

    /// Public key of this device's mailbox identity, or nil before the first key.
    public var mailboxOwnerKey: String? { readIdentity()?.publicKey }

    /// True when the open mailbox belongs to this device's key.
    public var mailboxOwned: Bool {
        guard let identity = readIdentity() else { return false }
        return openedMailbox?.ownerKey == identity.publicKey
    }

    /// The sample board in the floating panel; nil when you stand on that board yourself.
    public var viewedSample: SampleBoard? {
        guard let board = viewedBoard, board.boardId != boardId else { return nil }
        return board
    }

    /// Steps for adding a simple post to the sample board in the panel.
    public var sampleGuide: String {
        guard let board = viewedSample else { return "" }
        let center = board.center
        let radius = Int(contract.board.radiusMeters)
        let here: String
        if let user = userLocation {
            let meters = Int(UsaRules.haversineMeters(user, LatLng(lng: center.lng, lat: center.lat)).rounded())
            if UsaRules.canPostToBoard(user: user, boardCenter: LatLng(lng: center.lng, lat: center.lat), radiusMeters: contract.board.radiusMeters) {
                here = "You are \(meters) m from the center now, so you can post here."
            } else {
                here = "You are \(meters) m from the center now. Move inside the cell to post."
            }
        } else {
            here = "Your location is not known yet."
        }
        return "1. Your location must be inside this board’s cell: within \(radius) m of \(center.lat), \(center.lng). \(here)\n"
            + "2. Move your test location. iOS Simulator: xcrun simctl location booted set \(center.lat),\(center.lng). Android emulator: adb emu geo fix \(center.lng) \(center.lat). In a browser: DevTools → Sensors → Location → Other.\n"
            + "3. Tap “Use my location”. This board becomes your location board.\n"
            + "4. Type a short message in the Leave a message box and tap “Send” (up to \(contract.board.maxTextLength) characters). Tap “More options” for a snapshot, video, or sealed post."
    }

    public var breadcrumb: String {
        ["USA", drill.stateName, drill.city, drill.address]
            .filter { !$0.isEmpty }
            .joined(separator: " › ")
    }

    // MARK: - Location

    /// Default view: ask for the user's current location, with the USA as fallback.
    public func requestCurrentLocation() {
        let status = locationManager.authorizationStatus
        if status == .notDetermined {
            pendingLocationRequest = true
            locationManager.requestWhenInUseAuthorization()
            return
        }
        if status == .denied || status == .restricted {
            locateFailure("Location permission was not given. Showing the USA.")
            return
        }
        locationManager.requestLocation()
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        handleAuthorization(manager.authorizationStatus)
    }

    public func locationManager(_ manager: CLLocationManager, didChangeAuthorization status: CLAuthorizationStatus) {
        handleAuthorization(status)
    }

    private func handleAuthorization(_ status: CLAuthorizationStatus) {
        guard pendingLocationRequest else { return }
        if status == .authorizedWhenInUse || status == .authorizedAlways {
            pendingLocationRequest = false
            locationManager.requestLocation()
        } else if status == .denied || status == .restricted {
            pendingLocationRequest = false
            locateFailure("Location permission was not given. Showing the USA.")
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last else { return }
        setLocation(lng: location.coordinate.longitude, lat: location.coordinate.latitude)
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if let clError = error as? CLError, clError.code == .locationUnknown { return }
        locateFailure("Location is not available. Showing the USA.")
    }

    public func locateFailure(_ message: String) {
        notice = message
    }

    public func setLocation(lng: Double, lat: Double, message: String = "Showing your current location.") {
        let location = LatLng(lng: lng, lat: lat)
        guard UsaRules.isValidLocation(location) else {
            notice = "Location is not valid. Showing the USA."
            return
        }
        userLocation = location
        notice = message
        let state = optionalOf(UsaRules.stateAt(lng: lng, lat: lat, states: data.states))
        let city = state.flatMap {
            optionalOf(UsaRules.nearestCity(lng: lng, lat: lat, stateCode: $0.code, maxDegrees: 2, cities: data.cities))
        }
        if let state = state {
            drill = DrillState(level: .city, stateCode: state.code, stateName: state.name, city: city?.name ?? "", address: "")
        } else {
            drill = DrillState()
        }
        chosen = nil
        moveCamera(lng: lng, lat: lat, zoom: contract.view.locationZoom)
        loadBoard(lng: lng, lat: lat)
    }

    private func loadBoard(lng: Double, lat: Double) {
        let cell = contract.board.cellDegrees
        let id = UsaRules.boardIdFor(lng: lng, lat: lat, cellDegrees: cell)
        boardId = id
        boardCenter = UsaRules.boardCenterFor(lng: lng, lat: lat, cellDegrees: cell)
        posts = []
        opened = [:]
        resetMailboxForBoardChange()
        onRender?()
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            let fetched = self.transport.fetchBoard(boardId: id)
            DispatchQueue.main.async {
                if let error = self.errorOf(fetched) {
                    self.status = "Board could not load: \(error.message)"
                } else if let state = self.valueOf(fetched) {
                    self.posts = UsaRules.postsForBoard(state.posts, boardId: id)
                }
            }
        }
    }

    // MARK: - Camera and drill

    public func moveCamera(lng: Double, lat: Double, zoom: Double) {
        cameraCounter += 1
        cameraCommand = UsaCameraCommand(
            id: cameraCounter,
            lng: lng,
            lat: lat,
            zoom: UsaRules.clampZoom(zoom, contract)
        )
        onRender?()
    }

    /// Opens a sample board in the floating panel and moves the camera to its cell.
    public func selectSampleBoard(_ id: String) {
        guard let board = UsaRules.sampleBoardById(id, boards: data.sampleBoards) else { return }
        viewedBoard = board
        viewedPosts = []
        status = ""
        results = []
        resetMailboxForBoardChange()
        let region = optionalOf(UsaRules.stateByCode(board.state, states: data.states))
        drill = DrillState(level: .address, stateCode: board.state, stateName: region?.name ?? "", city: board.city, address: board.address)
        notice = "Sample board: \(board.name)."
        panelRequest += 1
        moveCamera(lng: board.center.lng, lat: board.center.lat, zoom: contract.view.locationZoom)
        let seeds = UsaRules.sampleBoardPosts(board)
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            let fetched = self.transport.fetchBoard(boardId: board.boardId)
            let merged: [BoardPost]
            if let state = self.valueOf(fetched) {
                merged = UsaRules.mergePosts(seeds, state.posts, self.contract)
            } else {
                merged = seeds
            }
            DispatchQueue.main.async {
                if self.viewedBoard?.id == board.id {
                    self.viewedPosts = UsaRules.postsForBoard(merged, boardId: board.boardId)
                }
            }
        }
    }

    /// Opens the user's location board in the panel (tapping its map pin).
    public func openOwnBoard() {
        viewedBoard = nil
        viewedPosts = []
        results = []
        status = ""
        notice = boardId.isEmpty ? "Showing the USA." : "Your location board."
        panelRequest += 1
        resetMailboxForBoardChange()
    }

    /// Closes the sample board panel and returns to the location board.
    public func closeSampleBoard() {
        viewedBoard = nil
        viewedPosts = []
        notice = userLocation != nil ? "Showing your location board." : "Showing the USA."
        resetMailboxForBoardChange()
    }

    public func showCountry() {
        drill = DrillState()
        chosen = nil
        results = []
        let view = UsaRules.initialView(location: nil, contract: contract)
        moveCamera(lng: view.centerLng, lat: view.centerLat, zoom: view.zoom)
        notice = "Showing the USA."
        onRender?()
    }

    public func runSearch() {
        results = UsaRules.searchLocal(query, data: data)
        status = results.isEmpty ? "No match. Try a restaurant, city, or neighborhood name." : ""
    }

    public func selectResult(_ result: PlaceSearchResult) {
        let state = optionalOf(UsaRules.stateByCode(result.stateCode, states: data.states))
        chosen = result
        results = []
        let isAddress = result.address != nil
        drill = DrillState(
            level: isAddress ? .address : .city,
            stateCode: result.stateCode,
            stateName: state?.name ?? "",
            city: result.city,
            address: isAddress ? result.label : ""
        )
        notice = "Showing this address: \(result.label)"
        moveCamera(
            lng: result.lng,
            lat: result.lat,
            zoom: isAddress ? contract.view.addressZoom : contract.view.cityZoom
        )
    }

    public func selectPlace(_ place: Place) {
        selectResult(
            PlaceSearchResult(
                label: "\(place.name) — \(place.address), \(place.city), \(place.state)",
                lng: place.lng,
                lat: place.lat,
                kind: "place",
                placeId: place.id,
                stateCode: place.state,
                city: place.city,
                address: "\(place.address), \(place.city), \(place.state)"
            )
        )
    }

    /// Map tap: nearest sample board, else nearest restaurant pin, else the state/city at that point.
    public func onMapTap(lng: Double, lat: Double) {
        if let sample = UsaRules.nearestSampleBoard(lng: lng, lat: lat, maxMeters: 60, boards: data.sampleBoards) {
            selectSampleBoard(sample.id)
            return
        }
        if let place = optionalOf(UsaRules.nearestPlace(lng: lng, lat: lat, maxMeters: 300, places: data.places)) {
            selectPlace(place)
            return
        }
        let state = optionalOf(UsaRules.stateAt(lng: lng, lat: lat, states: data.states))
        let city = optionalOf(
            UsaRules.nearestCity(lng: lng, lat: lat, stateCode: state?.code ?? "", maxDegrees: 2, cities: data.cities)
        )
        let label: String
        if let city = city {
            label = "\(city.name), \(city.state)"
        } else if let state = state {
            label = state.name
        } else {
            label = String(format: "Point %.4f, %.4f", lat, lng)
        }
        let result = PlaceSearchResult(
            label: label,
            lng: lng,
            lat: lat,
            kind: "place",
            placeId: nil,
            stateCode: state?.code ?? "",
            city: city?.name ?? "",
            address: label
        )
        chosen = result
        results = []
        drill = DrillState(
            level: .address,
            stateCode: state?.code ?? "",
            stateName: state?.name ?? "",
            city: city?.name ?? "",
            address: label
        )
        notice = "Showing this address: \(label)"
        moveCamera(lng: lng, lat: lat, zoom: contract.view.addressZoom)
    }

    public func onCameraIdle(_ zoom: Double) {
        let level = UsaRules.levelForZoom(zoom, contract)
        guard level != drill.level else { return }
        switch level {
        case .country:
            drill = DrillState()
        case .state:
            drill = DrillState(level: .state, stateCode: drill.stateCode, stateName: drill.stateName, city: "", address: "")
        case .city:
            drill = DrillState(level: .city, stateCode: drill.stateCode, stateName: drill.stateName, city: drill.city, address: "")
        case .address:
            drill = DrillState(level: .address, stateCode: drill.stateCode, stateName: drill.stateName, city: drill.city, address: drill.address)
        }
    }

    // MARK: - Composer

    public func attachMedia(bytes: Data, mime: String) {
        guard !bytes.isEmpty else {
            status = "That file is empty."
            return
        }
        guard let kind = UsaRules.postKindForMime(mime, contract) else {
            status = "Use a JPEG, PNG, or WebP image, or an MP4, WebM, or QuickTime video."
            return
        }
        draftKind = kind
        draftMedia = MediaAttachment(bytes: bytes, mime: mime, size: bytes.count)
        status = "Attached \(bytes.count / 1024) KB \(kind == .snapshot ? "snapshot" : "video")."
    }

    public func clearMedia() {
        draftMedia = nil
        status = ""
    }

    /// Fast path: leave one public note with the quick Leave a message box.
    public func quickPost() {
        guard !posting else { return }
        let text = quickText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else {
            status = "Write a short message first."
            return
        }
        draftKind = .note
        draftVisibility = .public
        draftMedia = nil
        draftText = text
        publish(quick: true)
    }

    public func publish(quick: Bool = false) {
        guard !posting else { return }
        guard let user = userLocation, let center = boardCenter,
              UsaRules.canPostToBoard(user: user, boardCenter: center, radiusMeters: contract.board.radiusMeters) else {
            status = "You can only post to the board at your current location (within \(Int(contract.board.radiusMeters)) m of its center). Allow location and try again."
            return
        }
        guard !boardId.isEmpty else {
            status = "Allow location to post to the board where you are."
            return
        }
        guard UsaRules.canAddPost(posts.count, contract) else {
            status = "This board is full. It holds \(contract.board.maxPostsPerBoard) posts."
            return
        }
        let kind = draftKind
        let text = draftText.trimmingCharacters(in: .whitespacesAndNewlines)
        let media = draftMedia
        let draft = PostDraft(
            kind: kind,
            text: text,
            mediaType: kind == .note ? nil : media?.mime,
            mediaSize: kind == .note ? 0 : (media?.size ?? 0)
        )
        let validation = UsaRules.validatePost(draft, contract)
        guard validation.ok else {
            status = validation.errors.first ?? "The post is not valid."
            return
        }
        let visibility = draftVisibility
        let passphrase = draftPassphrase
        if visibility == .zk && passphrase.count < 8 {
            status = "Use a passphrase of at least 8 characters for a sealed post."
            return
        }
        let targetBoard = boardId
        let createdAt = Int64(Date().timeIntervalSince1970 * 1000)
        let postId = UsaRules.makePostId(createdAt + Int64(text.count))
        posting = true
        status = "Posting…"
        let payloadMedia = kind == .note ? nil : media
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            let built = self.buildPost(
                kind: kind,
                text: text,
                media: payloadMedia,
                visibility: visibility,
                passphrase: passphrase,
                boardId: targetBoard,
                postId: postId,
                createdAt: createdAt
            )
            if let error = self.errorOf(built) {
                DispatchQueue.main.async {
                    self.status = error.message
                    self.posting = false
                }
                return
            }
            guard let post = self.valueOf(built) else { return }
            let published = self.transport.publishPost(post)
            DispatchQueue.main.async {
                self.posting = false
                if let error = self.errorOf(published) {
                    self.status = error.message
                } else if let state = self.valueOf(published) {
                    self.posts = UsaRules.postsForBoard(state.posts, boardId: targetBoard)
                    self.draftText = ""
                    if quick { self.quickText = "" }
                    self.draftMedia = nil
                    self.draftPassphrase = ""
                    self.status = quick ? "Message added to your board." : "Post added to your board."
                }
            }
        }
    }

    private func buildPost(
        kind: PostKind,
        text: String,
        media: MediaAttachment?,
        visibility: PostVisibility,
        passphrase: String,
        boardId: String,
        postId: String,
        createdAt: Int64
    ) -> Either<UsaError, BoardPost> {
        if visibility == .zk {
            let preparedResult = UsaZk.prepareKey(passphrase: passphrase, contract: contract)
            if let error = errorOf(preparedResult) {
                return Either.left(error)
            }
            guard let prepared = valueOf(preparedResult) else {
                return Either.left(UsaError("Could not prepare the sealing key."))
            }
            var payload: [String: Any] = ["kind": kind.rawValue, "text": text]
            if kind != .note, let media = media {
                let mediaId = "m" + UsaRules.makePostId(createdAt + Int64(media.size))
                let encryptedResult = UsaZk.encryptBytes(prepared.key, bytes: media.bytes, ivBytes: contract.zk.ivBytes)
                if let error = errorOf(encryptedResult) {
                    return Either.left(error)
                }
                guard let encrypted = valueOf(encryptedResult) else {
                    return Either.left(UsaError("Could not encrypt the media."))
                }
                let uploaded = transport.uploadMedia(
                    encrypted.bytes,
                    mediaId: mediaId,
                    mime: media.mime,
                    encrypted: true,
                    originalSize: media.size
                )
                if let error = errorOf(uploaded) {
                    return Either.left(error)
                }
                payload["media"] = [
                    "id": mediaId,
                    "mime": media.mime,
                    "size": media.size,
                    "encrypted": true,
                    "iv": encrypted.iv
                ]
            }
            guard let payloadData = try? JSONSerialization.data(withJSONObject: payload, options: []),
                  let payloadJSON = String(data: payloadData, encoding: .utf8) else {
                return Either.left(UsaError("The post payload is not valid."))
            }
            let sealed = UsaZk.sealPayloadWithKey(prepared, payloadJSON: payloadJSON, contract: contract)
            if let error = errorOf(sealed) {
                return Either.left(error)
            }
            guard let envelope = valueOf(sealed) else {
                return Either.left(UsaError("Could not seal the post."))
            }
            return Either.right(
                BoardPost(id: postId, boardId: boardId, createdAt: createdAt, author: "Neighbor", visibility: .zk, envelope: envelope)
            )
        }
        var mediaRef: MediaRef?
        if kind != .note, let media = media {
            let mediaId = "m" + UsaRules.makePostId(createdAt + Int64(media.size))
            let uploaded = transport.uploadMedia(
                media.bytes,
                mediaId: mediaId,
                mime: media.mime,
                encrypted: false,
                originalSize: media.size
            )
            if let error = errorOf(uploaded) {
                return Either.left(error)
            }
            mediaRef = valueOf(uploaded)
        }
        return Either.right(
            BoardPost(
                id: postId,
                boardId: boardId,
                createdAt: createdAt,
                author: "Neighbor",
                visibility: .public,
                kind: kind,
                text: text,
                media: mediaRef
            )
        )
    }

    // MARK: - Sealed posts

    public func openPost(_ post: BoardPost) {
        guard let envelope = post.envelope else { return }
        guard openPassphrase.count >= 8 else {
            status = "Enter the passphrase (8 or more characters) to open this sealed post."
            return
        }
        let passphrase = openPassphrase
        openingPostId = post.id
        status = ""
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            let result = self.openOnBackground(passphrase: passphrase, envelope: envelope)
            DispatchQueue.main.async {
                self.openingPostId = ""
                if let error = self.errorOf(result) {
                    self.status = error.message
                } else if let value = self.valueOf(result) {
                    self.opened[post.id] = value
                }
            }
        }
    }

    private func openOnBackground(passphrase: String, envelope: ZkEnvelope) -> Either<UsaError, UsaOpenedPost> {
        let openedPayload = UsaZk.openPayload(passphrase: passphrase, envelope: envelope, contract: contract)
        if let error = errorOf(openedPayload) {
            return Either.left(error)
        }
        guard let payload = valueOf(openedPayload) else {
            return Either.left(UsaError("This sealed post is damaged."))
        }
        guard let obj = (try? JSONSerialization.jsonObject(with: Data(payload.payloadJSON.utf8), options: [])) as? [String: Any] else {
            return Either.left(UsaError("This sealed post is damaged."))
        }
        let kind = PostKind(rawValue: (obj["kind"] as? String) ?? "note") ?? .note
        let text = (obj["text"] as? String) ?? ""
        var mediaBytes: Data?
        var mime = ""
        if let mediaObj = obj["media"] as? [String: Any] {
            let mediaId = (mediaObj["id"] as? String) ?? ""
            mime = (mediaObj["mime"] as? String) ?? ""
            let fetched = transport.fetchMedia(mediaId: mediaId)
            if let error = errorOf(fetched) {
                return Either.left(error)
            }
            guard let bytes = valueOf(fetched) else {
                return Either.left(UsaError("Media not found."))
            }
            let iv = (mediaObj["iv"] as? String) ?? ""
            if !iv.isEmpty {
                let decrypted = UsaZk.decryptBytes(payload.key, ivBase64: iv, bytes: bytes)
                if let error = errorOf(decrypted) {
                    return Either.left(error)
                }
                guard let plain = valueOf(decrypted) else {
                    return Either.left(UsaError("Could not decrypt the media."))
                }
                mediaBytes = plain
            } else {
                mediaBytes = bytes
            }
        }
        return Either.right(UsaOpenedPost(text: text, mediaBytes: mediaBytes, mediaMime: mime, kind: kind))
    }
    // MARK: - Personal mailboxes (P-070)

    private func resetMailboxForBoardChange() {
        openedMailbox = nil
        mailboxMessages = []
        openedMailboxMessages = [:]
        mailboxes = []
        if panelTab == "mailboxes" { refreshMailboxes() }
    }

    private func readIdentity() -> MailboxIdentity? {
        guard let data = UserDefaults.standard.data(forKey: Self.mailboxIdentityKey),
              let stored = try? JSONDecoder().decode(StoredMailboxIdentity.self, from: data) else {
            return nil
        }
        return MailboxIdentity(privateKeyRaw: stored.privateKeyRaw, publicKey: stored.publicKey, renewToken: stored.renewToken)
    }

    private func ensureIdentity() -> MailboxIdentity? {
        if let existing = readIdentity() { return existing }
        let result = UsaZk.generateMailboxIdentity()
        if let error = errorOf(result) {
            mailboxStatus = error.message
            return nil
        }
        guard let created = valueOf(result) else { return nil }
        let stored = StoredMailboxIdentity(privateKeyRaw: created.privateKeyRaw, publicKey: created.publicKey, renewToken: created.renewToken)
        if let data = try? JSONEncoder().encode(stored) {
            UserDefaults.standard.set(data, forKey: Self.mailboxIdentityKey)
        }
        return created
    }

    /// Offer the mailbox key to Apple Passwords (iCloud Keychain).
    public func saveMailboxKeyToPasswords() {
        guard let identity = readIdentity() else {
            mailboxStatus = "Create your mailbox key first."
            return
        }
        let payload: [String: Any] = [
            "version": 1,
            "kind": "foodienod-mailbox-key",
            "publicKey": identity.publicKey,
            "privateKeyRaw": identity.privateKeyRaw,
            "renewToken": identity.renewToken,
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]) else {
            mailboxStatus = "Could not prepare the key for Apple Passwords."
            return
        }
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrSynchronizable as String: kCFBooleanTrue as Any,
            kSecAttrServer as String: "foodienod.app",
            kSecAttrAccount as String: identity.publicKey,
        ]
        let update: [String: Any] = [kSecValueData as String: data]
        var status = SecItemUpdate(query as CFDictionary, update as CFDictionary)
        if status == errSecItemNotFound {
            var item = query
            item[kSecAttrLabel as String] = "Foodienod mailbox key"
            item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlocked
            item[kSecValueData as String] = data
            status = SecItemAdd(item as CFDictionary, nil)
        }
        mailboxStatus = status == errSecSuccess
            ? "Key saved to Apple Passwords (iCloud Keychain)."
            : "Could not save the key to Apple Passwords."
    }

    private func storedWalletId() -> String {
        UserDefaults.standard.string(forKey: Self.mailboxWalletKey) ?? ""
    }

    private func storeWalletId(_ walletId: String) {
        if !walletId.isEmpty { UserDefaults.standard.set(walletId, forKey: Self.mailboxWalletKey) }
    }

    private func mailboxWhen(_ timestamp: Int64) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "UTC")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: Date(timeIntervalSince1970: Double(timestamp) / 1000)) + " UTC"
    }

    /// Switch the panel tab: Board or Mailboxes.
    public func selectPanelTab(_ tab: String) {
        panelTab = tab == "mailboxes" ? "mailboxes" : "board"
        mailboxStatus = ""
        if panelTab == "board" {
            openedMailbox = nil
            mailboxMessages = []
            openedMailboxMessages = [:]
        } else {
            refreshMailboxes()
        }
    }

    public func refreshMailboxes() {
        loadMailboxTab(openedId: openedMailbox?.id)
    }

    public func openMailbox(_ id: String) {
        panelTab = "mailboxes"
        mailboxStatus = ""
        openedMailboxMessages = [:]
        loadMailboxTab(openedId: id)
    }

    public func closeMailbox() {
        openedMailbox = nil
        mailboxMessages = []
        openedMailboxMessages = [:]
        mailboxStatus = ""
        refreshMailboxes()
    }

    private func loadMailboxTab(openedId: String?) {
        guard let mt = mailboxTransport else { return }
        let target = mailboxTargetBoard
        if target.isEmpty {
            mailboxes = []
            openedMailbox = nil
            mailboxMessages = []
            openedMailboxMessages = [:]
            return
        }
        let walletId = storedWalletId()
        let identity = readIdentity()
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            let wallet = self.valueOf(mt.fetchWallet(walletId: walletId))
            if let wallet = wallet { self.storeWalletId(wallet.walletId) }
            let list = self.valueOf(mt.fetchMailboxes(boardId: target)) ?? []
            let view = openedId.flatMap { id in list.first { $0.id == id } }
            let messages = view.flatMap { self.valueOf(mt.fetchMailboxMessages(mailboxId: $0.id)) } ?? []
            var opened: [String: UsaOpenedMailboxMessage] = [:]
            if let view = view, let identity = identity, identity.publicKey == view.ownerKey {
                for message in messages {
                    if let decrypted = self.decryptMailboxMessage(identity: identity, message: message) {
                        opened[message.id] = decrypted
                    }
                }
            }
            DispatchQueue.main.async {
                if let wallet = wallet { self.mailboxWallet = wallet }
                self.mailboxes = list
                self.openedMailbox = view
                self.mailboxMessages = messages
                self.openedMailboxMessages = opened
            }
        }
    }

    private func decryptMailboxMessage(identity: MailboxIdentity, message: MailboxMessage) -> UsaOpenedMailboxMessage? {
        guard let opened = valueOf(UsaZk.openMailboxEnvelope(identity: identity, envelope: message.envelope, contract: contract)) else {
            return nil
        }
        guard let obj = (try? JSONSerialization.jsonObject(with: Data(opened.payloadJSON.utf8), options: [])) as? [String: Any] else {
            return nil
        }
        let text = (obj["text"] as? String) ?? ""
        let kind = (obj["kind"] as? String) ?? "note"
        var bytes: Data?
        var mime = ""
        if let mediaObj = obj["media"] as? [String: Any] {
            mime = (mediaObj["mime"] as? String) ?? ""
            let mediaId = (mediaObj["id"] as? String) ?? ""
            if let fetched = valueOf(transport.fetchMedia(mediaId: mediaId)) {
                let iv = (mediaObj["iv"] as? String) ?? ""
                bytes = iv.isEmpty ? fetched : valueOf(UsaZk.decryptBytes(opened.key, ivBase64: iv, bytes: fetched))
            }
        }
        return UsaOpenedMailboxMessage(text: text, kind: kind, mediaBytes: bytes, mediaMime: mime)
    }

    /// Create a paid personal mailbox on the viewed tile.
    public func createMailbox() {
        guard !mailboxPosting else { return }
        guard let mt = mailboxTransport else {
            mailboxStatus = "This build has no mailbox relay."
            return
        }
        let target = mailboxTargetBoard
        guard !target.isEmpty else {
            mailboxStatus = "Allow location first to find this tile."
            return
        }
        guard let name = UsaRules.validMailboxName(mailboxName, cfg: contract) else {
            mailboxStatus = "Enter a mailbox name of 1 to \(contract.mailbox.maxNameLength) characters."
            return
        }
        guard let identity = ensureIdentity() else { return }
        mailboxPosting = true
        mailboxStatus = "Paying and creating your mailbox…"
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            var message = ""
            var walletId = self.storedWalletId()
            if let wallet = self.valueOf(mt.fetchWallet(walletId: walletId)) {
                walletId = wallet.walletId
                self.storeWalletId(walletId)
                let made = mt.createMailbox(boardId: target, name: name, ownerKey: identity.publicKey, renewToken: identity.renewToken, walletId: walletId)
                if let error = self.errorOf(made) {
                    message = error.message
                } else if let mailbox = self.valueOf(made) {
                    message = "Mailbox “\(mailbox.name)” created. Active until \(self.mailboxWhen(mailbox.expiresAt))."
                }
            } else {
                message = "The wallet could not load."
            }
            DispatchQueue.main.async {
                self.mailboxStatus = message
                if message.hasPrefix("Mailbox “") { self.mailboxName = "" }
                self.mailboxPosting = false
                self.refreshMailboxes()
            }
        }
    }

    /// Renew the user's own mailbox with another micro-payment.
    public func renewMailbox(_ mailboxId: String) {
        guard !mailboxPosting else { return }
        guard let mt = mailboxTransport else { return }
        guard let identity = ensureIdentity() else { return }
        mailboxPosting = true
        mailboxStatus = "Paying and renewing the mailbox…"
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            var message = ""
            var walletId = self.storedWalletId()
            if let wallet = self.valueOf(mt.fetchWallet(walletId: walletId)) {
                walletId = wallet.walletId
                self.storeWalletId(walletId)
                let renewed = mt.renewMailbox(mailboxId: mailboxId, renewToken: identity.renewToken, walletId: walletId)
                if let error = self.errorOf(renewed) {
                    message = error.message
                } else if let mailbox = self.valueOf(renewed) {
                    message = "Mailbox renewed. Active until \(self.mailboxWhen(mailbox.expiresAt))."
                }
            } else {
                message = "The wallet could not load."
            }
            DispatchQueue.main.async {
                self.mailboxStatus = message
                self.mailboxPosting = false
                self.refreshMailboxes()
            }
        }
    }

    /// Start a wallet top-up with the payment provider. onCheckout gets the hosted
    /// checkout URL when the provider needs a browser; demo mode credits at once
    /// and does not call it. The callback runs on the main thread.
    public func topUpWallet(amountMicros: Int64, onCheckout: @escaping (String) -> Void) {
        guard !mailboxPosting else { return }
        guard let mt = mailboxTransport else {
            mailboxStatus = "This build has no mailbox relay."
            return
        }
        mailboxPosting = true
        mailboxStatus = "Starting the payment…"
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            var message = ""
            var checkoutUrl = ""
            var updatedWallet: MailboxWallet?
            var walletId = self.storedWalletId()
            if let wallet = self.valueOf(mt.fetchWallet(walletId: walletId)) {
                walletId = wallet.walletId
                self.storeWalletId(walletId)
                let result = mt.topUpWallet(walletId: walletId, amountMicros: amountMicros)
                if let error = self.errorOf(result) {
                    message = error.message
                } else if let topUp = self.valueOf(result) {
                    if let wallet = topUp.wallet {
                        updatedWallet = wallet
                        self.mailboxWallet = wallet
                    }
                    checkoutUrl = topUp.redirectUrl
                    if topUp.redirectUrl.isEmpty {
                        message = topUp.paid ? "Funds added to your wallet." : "Payment is still pending. Refresh in a moment."
                    } else {
                        message = "Finish the payment in your browser, then reopen Mailboxes to refresh your balance."
                    }
                }
            } else {
                message = "The wallet could not load."
            }
            DispatchQueue.main.async {
                if let wallet = updatedWallet { self.mailboxWallet = wallet }
                self.mailboxStatus = message
                self.mailboxPosting = false
                if !checkoutUrl.isEmpty { onCheckout(checkoutUrl) }
            }
        }
    }

    public func clearMailboxMedia() {
        mailboxMedia = nil
    }

    /// Attach an image or video to the next encrypted mailbox message.
    public func attachMailboxMedia(bytes: Data, mime: String) {
        guard !bytes.isEmpty else {
            mailboxStatus = "That file is empty."
            return
        }
        let isImage = contract.board.allowedImageTypes.contains(mime) && bytes.count <= contract.board.maxSnapshotBytes
        let isVideo = contract.board.allowedVideoTypes.contains(mime) && bytes.count <= contract.board.maxVideoBytes
        guard isImage || isVideo else {
            mailboxStatus = "Choose a JPEG, PNG, WebP image (up to 5 MB) or an MP4, WebM, QuickTime video (up to 25 MB)."
            return
        }
        mailboxMedia = MediaAttachment(bytes: bytes, mime: mime, size: bytes.count)
        mailboxStatus = ""
    }

    /// Encrypt the mailbox message (and optional media) for the owner and send it.
    public func sendMailboxMessage() {
        guard !mailboxPosting else { return }
        guard let mt = mailboxTransport, let mailbox = openedMailbox, let user = userLocation else { return }
        guard let center = UsaRules.mailboxBoardCenter(boardId: mailbox.boardId, cellDegrees: contract.board.cellDegrees),
              UsaRules.canPostToBoard(user: user, boardCenter: center, radiusMeters: contract.board.radiusMeters) else {
            mailboxStatus = "You must be within \(Int(contract.board.radiusMeters)) m of this tile’s center to leave a message."
            return
        }
        let check = UsaRules.validateMailboxText(mailboxText, cfg: contract)
        guard check.ok else {
            mailboxStatus = "A mailbox message can hold up to \(contract.mailbox.maxTextLength) characters."
            return
        }
        let text = check.text
        let media = mailboxMedia
        guard !text.isEmpty || media != nil else {
            mailboxStatus = "Write a message or choose an image or video."
            return
        }
        mailboxPosting = true
        mailboxStatus = "Encrypting your message…"
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            var message = ""
            let preparedResult = UsaZk.prepareMailboxSeal(ownerKeyBase64: mailbox.ownerKey, contract: self.contract)
            if let error = self.errorOf(preparedResult) {
                message = error.message
            } else if let prepared = self.valueOf(preparedResult) {
                var payload: [String: Any] = ["text": text]
                if let media = media {
                    payload["kind"] = media.mime.hasPrefix("video/") ? "video" : "snapshot"
                    let encResult = UsaZk.encryptBytes(prepared.key, bytes: media.bytes, ivBytes: self.contract.zk.ivBytes)
                    if let error = self.errorOf(encResult) {
                        message = error.message
                    } else if let encrypted = self.valueOf(encResult) {
                        let mediaId = "m" + UsaRules.makePostId(Int64(Date().timeIntervalSince1970 * 1000) + Int64(media.bytes.count))
                        let upload = self.transport.uploadMedia(encrypted.bytes, mediaId: mediaId, mime: media.mime, encrypted: true, originalSize: media.bytes.count)
                        if let error = self.errorOf(upload) {
                            message = error.message
                        } else if let uploaded = self.valueOf(upload) {
                            payload["media"] = ["id": uploaded.id, "mime": media.mime, "size": media.bytes.count, "iv": encrypted.iv]
                        }
                    }
                } else {
                    payload["kind"] = "note"
                }
                if message.isEmpty {
                    let jsonData = (try? JSONSerialization.data(withJSONObject: payload, options: [])) ?? Data()
                    let json = String(data: jsonData, encoding: .utf8) ?? "{}"
                    let sealed = UsaZk.sealMailboxPayload(prepared, payloadJSON: json, contract: self.contract)
                    if let error = self.errorOf(sealed) {
                        message = error.message
                    } else if let envelope = self.valueOf(sealed) {
                        let sent = mt.sendMailboxMessage(mailboxId: mailbox.id, envelope: envelope, lng: user.lng, lat: user.lat)
                        if let error = self.errorOf(sent) {
                            message = error.message
                        }
                    }
                }
            }
            DispatchQueue.main.async {
                if message.isEmpty {
                    self.mailboxText = ""
                    self.mailboxMedia = nil
                    self.mailboxStatus = "Encrypted message sent. Only the owner can open it."
                } else {
                    self.mailboxStatus = message
                }
                self.mailboxPosting = false
                self.loadMailboxTab(openedId: mailbox.id)
            }
        }
    }

}
#endif
