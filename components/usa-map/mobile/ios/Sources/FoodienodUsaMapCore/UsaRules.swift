import Foundation
import Bow

/// Pure rules for the USA map and location boards. Mirrors
/// proofs/UsaMap.lean, components/usa-map/web/rules.ts, and the Android core.
public enum UsaRules {
    public static let earthRadiusMeters = 6371008.8

    private static func toRad(_ degrees: Double) -> Double { degrees * Double.pi / 180.0 }

    public static func haversineMeters(_ a: LatLng, _ b: LatLng) -> Double {
        let dLat = toRad(b.lat - a.lat)
        let dLng = toRad(b.lng - a.lng)
        let h = sin(dLat / 2) * sin(dLat / 2)
            + cos(toRad(a.lat)) * cos(toRad(b.lat)) * sin(dLng / 2) * sin(dLng / 2)
        return 2 * earthRadiusMeters * asin(min(1.0, sqrt(h)))
    }

    public static func withinRadius(_ a: LatLng, _ b: LatLng, radiusMeters: Double) -> Bool {
        haversineMeters(a, b) <= radiusMeters
    }

    public static func canPostToBoard(user: LatLng?, boardCenter: LatLng, radiusMeters: Double) -> Bool {
        guard let user = user else { return false }
        return withinRadius(user, boardCenter, radiusMeters: radiusMeters)
    }

    public static func boardCell(for lng: Double, lat: Double, cellDegrees: Double) -> (x: Int, y: Int) {
        (x: Int(floor(lng / cellDegrees)), y: Int(floor(lat / cellDegrees)))
    }

    public static func boardIdAtCell(_ x: Int, _ y: Int) -> String {
        "b:\(x):\(y)"
    }

    public static func boardIdFor(lng: Double, lat: Double, cellDegrees: Double) -> String {
        let cell = boardCell(for: lng, lat: lat, cellDegrees: cellDegrees)
        return boardIdAtCell(cell.x, cell.y)
    }

    public static func boardCenterFor(lng: Double, lat: Double, cellDegrees: Double) -> LatLng {
        let cell = boardCell(for: lng, lat: lat, cellDegrees: cellDegrees)
        return boardCenterAtCell(cell.x, cell.y, cellDegrees: cellDegrees)
    }

    public static func boardCenterAtCell(_ x: Int, _ y: Int, cellDegrees: Double) -> LatLng {
        LatLng(lng: (Double(x) + 0.5) * cellDegrees, lat: (Double(y) + 0.5) * cellDegrees)
    }

    public static func parseBoardId(_ id: String) -> (x: Int, y: Int)? {
        let pattern = "^b:(-?\\d+):(-?\\d+)$"
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return nil }
        let range = NSRange(id.startIndex..<id.endIndex, in: id)
        guard let match = regex.firstMatch(in: id, range: range),
              let xRange = Range(match.range(at: 1), in: id),
              let yRange = Range(match.range(at: 2), in: id),
              let x = Int(id[xRange]),
              let y = Int(id[yRange]) else {
            return nil
        }
        return (x, y)
    }

    public static func isValidBoardId(_ id: String) -> Bool {
        parseBoardId(id) != nil
    }

    public static func clampZoom(_ zoom: Double, _ contract: UsaContract) -> Double {
        if !zoom.isFinite { return contract.view.fallbackZoom }
        return min(contract.view.maxZoom, max(contract.view.minZoom, zoom))
    }

    public static func levelForZoom(_ zoom: Double, _ contract: UsaContract) -> DrillLevel {
        if zoom < contract.drill.minZoom(for: .state) { return .country }
        if zoom < contract.drill.minZoom(for: .city) { return .state }
        if zoom < contract.drill.minZoom(for: .address) { return .city }
        return .address
    }

    public static func drillNext(_ level: DrillLevel) -> DrillLevel {
        let order = DrillLevel.allCases
        guard let index = order.firstIndex(of: level) else { return .address }
        return order[min(order.count - 1, index + 1)]
    }

    public static func isValidLocation(_ location: LatLng?) -> Bool {
        guard let point = location else { return false }
        return point.lng.isFinite && point.lat.isFinite
            && point.lng >= -180 && point.lng <= 180
            && point.lat >= -90 && point.lat <= 90
    }

    /// Default view: the user's current location when known, else the USA.
    public static func initialView(location: LatLng?, contract: UsaContract) -> InitialView {
        if let point = location, isValidLocation(point) {
            return InitialView(centerLng: point.lng, centerLat: point.lat, zoom: contract.view.locationZoom, source: "location")
        }
        return InitialView(
            centerLng: contract.view.fallbackLng,
            centerLat: contract.view.fallbackLat,
            zoom: contract.view.fallbackZoom,
            source: "usa"
        )
    }

    public static func stateAt(lng: Double, lat: Double, states: [StateRegion]) -> Option<StateRegion> {
        for state in states {
            let b = state.bounds
            if lng >= b.west && lng <= b.east && lat >= b.south && lat <= b.north {
                return Option<StateRegion>.some(state)
            }
        }
        return Option<StateRegion>.none()
    }

    public static func stateByCode(_ code: String, states: [StateRegion]) -> Option<StateRegion> {
        guard let found = states.first(where: { $0.code == code }) else { return Option<StateRegion>.none() }
        return Option<StateRegion>.some(found)
    }

    public static func nearestCity(
        lng: Double,
        lat: Double,
        stateCode: String = "",
        maxDegrees: Double = 2,
        cities: [City]
    ) -> Option<City> {
        var best: City?
        var bestScore = Double.greatestFiniteMagnitude
        for city in cities {
            if !stateCode.isEmpty && city.state != stateCode { continue }
            let score = haversineMeters(LatLng(lng: lng, lat: lat), LatLng(lng: city.lng, lat: city.lat))
            if score < bestScore {
                bestScore = score
                best = city
            }
        }
        guard let found = best else { return Option<City>.none() }
        let maxMeters = maxDegrees * Double.pi * earthRadiusMeters / 180.0
        return bestScore <= maxMeters ? Option<City>.some(found) : Option<City>.none()
    }

    public static func nearestPlace(
        lng: Double,
        lat: Double,
        maxMeters: Double = 150,
        places: [Place]
    ) -> Option<Place> {
        var best: Place?
        var bestScore = maxMeters
        for place in places {
            let distance = haversineMeters(LatLng(lng: lng, lat: lat), LatLng(lng: place.lng, lat: place.lat))
            if distance <= bestScore {
                bestScore = distance
                best = place
            }
        }
        guard let found = best else { return Option<Place>.none() }
        return Option<Place>.some(found)
    }

    public static func citiesInState(_ stateCode: String, cities: [City]) -> [City] {
        cities.filter { $0.state == stateCode }
    }

    public static func placesInState(_ stateCode: String, places: [Place]) -> [Place] {
        places.filter { $0.state == stateCode }
    }

    public static func sampleBoardById(_ id: String, boards: [SampleBoard]) -> SampleBoard? {
        boards.first { $0.id == id || $0.boardId == id }
    }

    /// Seed posts of a sample board in board wire shape.
    public static func sampleBoardPosts(_ board: SampleBoard) -> [BoardPost] {
        board.posts.map { post in
            BoardPost(
                id: post.id,
                boardId: board.boardId,
                createdAt: post.createdAt,
                author: post.author,
                visibility: .public,
                kind: .note,
                text: post.text
            )
        }
    }

    public static func nearestSampleBoard(
        lng: Double,
        lat: Double,
        maxMeters: Double = 80,
        boards: [SampleBoard]
    ) -> SampleBoard? {
        var best: SampleBoard?
        var bestScore = maxMeters
        for board in boards {
            let distance = haversineMeters(LatLng(lng: lng, lat: lat), LatLng(lng: board.center.lng, lat: board.center.lat))
            if distance <= bestScore {
                bestScore = distance
                best = board
            }
        }
        return best
    }

    /// Local place and city search. Street addresses use the online geocoder.
    public static func searchLocal(_ query: String, data: UsaData) -> [PlaceSearchResult] {
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if needle.isEmpty { return [] }
        var results: [PlaceSearchResult] = []
        for place in data.places {
            let haystack = "\(place.name) \(place.category) \(place.address) \(place.city) \(place.state)".lowercased()
            if haystack.contains(needle) {
                results.append(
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
        }
        for city in data.cities {
            let haystack = "\(city.name) \(city.state)".lowercased()
            if haystack.contains(needle) {
                results.append(
                    PlaceSearchResult(
                        label: "\(city.name), \(city.state)",
                        lng: city.lng,
                        lat: city.lat,
                        kind: "city",
                        placeId: nil,
                        stateCode: city.state,
                        city: city.name,
                        address: nil
                    )
                )
            }
        }
        return Array(results.prefix(8))
    }

    public static func zoomForState(_ state: StateRegion, _ contract: UsaContract) -> Double {
        let span = max(state.bounds.east - state.bounds.west, state.bounds.north - state.bounds.south)
        let zoom = log2(360.0 / max(span, 0.2)) - 1.35
        return clampZoom(min(contract.view.stateFitMaxZoom, zoom), contract)
    }

    public static func postKindForMime(_ mime: String, _ contract: UsaContract) -> PostKind? {
        let value = mime.lowercased()
        if contract.board.allowedImageTypes.contains(value) { return .snapshot }
        if contract.board.allowedVideoTypes.contains(value) { return .video }
        return nil
    }

    public static func mediaLimitFor(_ kind: PostKind, _ contract: UsaContract) -> Int {
        kind == .snapshot ? contract.board.maxSnapshotBytes : contract.board.maxVideoBytes
    }

    public static func validatePost(_ draft: PostDraft, _ contract: UsaContract) -> PostValidation {
        var errors: [String] = []
        let text = draft.text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let kind = draft.kind else {
            return PostValidation(ok: false, errors: ["Choose a note, a snapshot, or a video."])
        }
        let maxText = contract.board.maxTextLength
        if kind == .note {
            if text.isEmpty { errors.append("Write a short note.") }
            if text.count > maxText { errors.append("Notes can be at most \(maxText) characters.") }
        } else {
            if text.count > maxText { errors.append("Text can be at most \(maxText) characters.") }
            guard let type = draft.mediaType, !type.isEmpty else {
                errors.append(kind == .snapshot ? "Choose a snapshot to post." : "Choose a video to post.")
                return PostValidation(ok: false, errors: errors)
            }
            let allowed = kind == .snapshot ? contract.board.allowedImageTypes : contract.board.allowedVideoTypes
            if !allowed.contains(type.lowercased()) {
                errors.append(kind == .snapshot ? "Use a JPEG, PNG, or WebP image." : "Use an MP4, WebM, or QuickTime video.")
            }
            let limit = mediaLimitFor(kind, contract)
            if draft.mediaSize <= 0 {
                errors.append("The file is empty.")
            } else if draft.mediaSize > limit {
                let mb = Int((Double(limit) / 1048576.0).rounded())
                errors.append(kind == .snapshot ? "Snapshots can be at most \(mb) MB." : "Videos can be at most \(mb) MB.")
            }
        }
        return PostValidation(ok: errors.isEmpty, errors: errors)
    }

    public static func canAddPost(_ count: Int, _ contract: UsaContract) -> Bool {
        count < contract.board.maxPostsPerBoard
    }

    public static func pickNewerPost(_ a: BoardPost, _ b: BoardPost) -> BoardPost {
        if a.createdAt < b.createdAt { return b }
        if b.createdAt < a.createdAt { return a }
        return a.id < b.id ? b : a
    }

    public static func sortPostsNewestFirst(_ posts: [BoardPost]) -> [BoardPost] {
        posts.sorted { a, b in
            if a.createdAt != b.createdAt { return a.createdAt > b.createdAt }
            return a.id > b.id
        }
    }

    /// Adds one post and caps the board at the contract limit.
    public static func appendPost(_ posts: [BoardPost], _ post: BoardPost, _ contract: UsaContract) -> [BoardPost] {
        Array(sortPostsNewestFirst(posts + [post]).prefix(contract.board.maxPostsPerBoard))
    }

    /// Commutative, idempotent merge: newest entry per post id wins (higher id
    /// on a tie), and each board is capped at `maxPostsPerBoard`.
    public static func mergePosts(_ local: [BoardPost], _ remote: [BoardPost], _ contract: UsaContract) -> [BoardPost] {
        var byId: [String: BoardPost] = [:]
        for post in local + remote where !post.id.isEmpty {
            if let existing = byId[post.id] {
                byId[post.id] = pickNewerPost(existing, post)
            } else {
                byId[post.id] = post
            }
        }
        var counts: [String: Int] = [:]
        var out: [BoardPost] = []
        for post in sortPostsNewestFirst(Array(byId.values)) {
            let count = counts[post.boardId] ?? 0
            if count >= contract.board.maxPostsPerBoard { continue }
            counts[post.boardId] = count + 1
            out.append(post)
        }
        return out
    }

    public static func postsForBoard(_ posts: [BoardPost], boardId: String) -> [BoardPost] {
        sortPostsNewestFirst(posts.filter { $0.boardId == boardId })
    }

    public static func isZkEnvelope(_ envelope: ZkEnvelope?, _ contract: UsaContract) -> Bool {
        guard let e = envelope else { return false }
        return e.v == contract.zk.envelopeVersion
            && e.kdf == contract.zk.kdf
            && e.iterations >= 10000
            && !e.salt.isEmpty
            && !e.iv.isEmpty
            && !e.ciphertext.isEmpty
    }

    public static func isSealedPost(_ post: BoardPost) -> Bool {
        post.visibility == .zk || post.envelope != nil
    }

    /// A sealed post is readable only with the passphrase key.
    public static func canReadPost(_ post: BoardPost, hasKey: Bool) -> Bool {
        !isSealedPost(post) || hasKey
    }

    /// Board pins closer than this many pixels cluster at low zoom.
    public static let boardPinClusterRadius = 56

    /// Pins stop clustering at this zoom and show one message-board pin each.
    public static let boardPinClusterMaxZoom = 13

    /// Highest number shown in the recent-message badge before it becomes 99+.
    public static let recentMessageBadgeCap = 99

    /// Text for the recent-message badge on a board pin. The board keeps the newest
    /// posts (at most 200), so its post count is the number of recent messages.
    public static func recentMessageBadge(_ count: Int, cap: Int = recentMessageBadgeCap) -> String {
        count > cap ? "\(cap)+" : String(max(0, count))
    }

    private static let idAlphabet = Array("0123456789abcdefghijklmnopqrstuvwxyz")

    public static func makePostId(_ seed: Int64) -> String {
        var out = ""
        var state = Int32(truncatingIfNeeded: (abs(seed) &+ 0x9e3779b9) & 0xffffffff)
        for i in 0..<16 {
            let mixed = Int64(UInt32(bitPattern: state ^ (state >> 15)))
            state = Int32(truncatingIfNeeded: (mixed &* 2246822519 &+ Int64(i)) & 0xffffffff)
            let value = Int(UInt32(bitPattern: state) % UInt32(idAlphabet.count))
            out.append(idAlphabet[value])
        }
        return out
    }

    // MARK: - Personal mailboxes (P-070)

    /// Short USD text for a micro-payment amount (1000 micros -> "$0.001").
    public static func formatMicros(_ micros: Int64, currency: String = "USD") -> String {
        let value = max(0, micros)
        let whole = value / 1_000_000
        let fraction = value % 1_000_000
        var fractionText = String(format: "%06lld", fraction)
        while fractionText.hasSuffix("0") { fractionText.removeLast() }
        let text = fractionText.isEmpty ? "\(whole)" : "\(whole).\(fractionText)"
        return currency == "USD" ? "$" + text : text + " " + currency
    }

    public static func mailboxPriceText(_ cfg: UsaContract) -> String {
        "\(formatMicros(cfg.mailbox.priceMicros, currency: cfg.mailbox.currency)) / \(cfg.mailbox.periodDays) days"
    }

    public static func mailboxActive(expiresAt: Int64, now: Int64 = Int64(Date().timeIntervalSince1970 * 1000)) -> Bool {
        expiresAt > now
    }

    /// A renewal adds one period from now, or from the current end while active.
    public static func renewedExpiry(expiresAt: Int64, now: Int64, periodDays: Int = 30) -> Int64 {
        max(expiresAt, now) + Int64(periodDays) * 86_400_000
    }

    public static func validMailboxName(_ name: String?, cfg: UsaContract) -> String? {
        guard let name = name else { return nil }
        let cleaned = name
            .components(separatedBy: .controlCharacters).joined(separator: " ")
            .components(separatedBy: .whitespacesAndNewlines).filter { !$0.isEmpty }.joined(separator: " ")
        if cleaned.isEmpty || cleaned.count > cfg.mailbox.maxNameLength { return nil }
        return cleaned
    }

    public static func validateMailboxText(_ text: String?, cfg: UsaContract) -> (ok: Bool, text: String) {
        let clean = (text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return (clean.count <= cfg.mailbox.maxTextLength, clean)
    }

    /// Raw P-256 public key: 65 bytes, uncompressed point (starts with 0x04), base64.
    public static func isValidOwnerKey(_ key: String?) -> Bool {
        guard let key = key, let data = Data(base64Encoded: key) else { return false }
        return data.count == 65 && data.first == 0x04
    }

    public static func mailboxBoardCenter(boardId: String, cellDegrees: Double) -> LatLng? {
        guard let cell = parseBoardId(boardId) else { return nil }
        return boardCenterAtCell(cell.x, cell.y, cellDegrees: cellDegrees)
    }

}
