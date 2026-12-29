import XCTest
import Bow
@testable import FoodienodUsaMapCore

final class UsaMapCoreTests: XCTestCase {
    private func loadData() throws -> UsaData {
        let result = UsaResources.load()
        let data: UsaData? = result.fold({ _ in nil }, { $0 })
        guard let loaded = data else {
            throw NSError(domain: "FoodienodUsaMapCoreTests", code: 1, userInfo: nil)
        }
        return loaded
    }

    private func post(_ id: String, _ boardId: String, _ createdAt: Int64, _ text: String = "note") -> BoardPost {
        BoardPost(id: id, boardId: boardId, createdAt: createdAt, author: "Neighbor", visibility: .public, kind: .note, text: text)
    }

    private let sf = LatLng(lng: -122.4194, lat: 37.7749)

    private func rightValue<B>(_ either: Either<UsaError, B>) -> B? {
        either.fold({ _ -> B? in nil }, { $0 })
    }

    func testSharedContractAndDataMatchLeanSeedProofs() throws {
        let data = try loadData()
        let c = data.contract
        XCTAssertEqual(c.provider.styleUrl, "https://tiles.openfreemap.org/styles/bright")
        XCTAssertEqual(c.board.radiusMeters, 150, accuracy: 0)
        XCTAssertEqual(c.board.cellDegrees, 0.0015, accuracy: 0)
        XCTAssertEqual(c.board.maxTextLength, 280)
        XCTAssertEqual(c.board.maxSnapshotBytes, 5242880)
        XCTAssertEqual(c.board.maxVideoBytes, 26214400)
        XCTAssertEqual(c.board.maxPostsPerBoard, 200)
        XCTAssertEqual(c.view.fallbackZoom, 3.2, accuracy: 0)
        XCTAssertEqual(c.view.locationZoom, 16, accuracy: 0)
        XCTAssertEqual(c.zk.kdf, "PBKDF2-SHA256")
        XCTAssertEqual(c.zk.iterations, 210000)
        XCTAssertEqual(c.zk.cipher, "AES-256-GCM")
        XCTAssertEqual(c.drill.minZoom(for: .country), 2.5)
        XCTAssertEqual(c.drill.minZoom(for: .state), 5)
        XCTAssertEqual(c.drill.minZoom(for: .city), 10)
        XCTAssertEqual(c.drill.minZoom(for: .address), 15)
        XCTAssertEqual(data.states.count, 51)
        XCTAssertEqual(data.cities.count, 80)
        XCTAssertEqual(data.places.count, 18)
        XCTAssertEqual(Set(data.states.map { $0.code }).count, 51)
        XCTAssertEqual(Set(data.places.map { $0.id }).count, 18)
    }

    func testSampleBoardsAreSeededAtTheirCell() throws {
        let data = try loadData()
        XCTAssertEqual(data.sampleBoards.count, 6)
        XCTAssertEqual(Set(data.sampleBoards.map { $0.id }).count, 6)
        for board in data.sampleBoards {
            XCTAssertEqual(
                UsaRules.boardIdFor(lng: board.center.lng, lat: board.center.lat, cellDegrees: data.contract.board.cellDegrees),
                board.boardId
            )
            XCTAssertEqual(UsaRules.sampleBoardById(board.id, boards: data.sampleBoards)?.id, board.id)
            XCTAssertEqual(
                UsaRules.nearestSampleBoard(lng: board.center.lng, lat: board.center.lat, maxMeters: 80, boards: data.sampleBoards)?.boardId,
                board.boardId
            )
            XCTAssertGreaterThanOrEqual(board.posts.count, 2)
            XCTAssertEqual(UsaRules.sampleBoardPosts(board).count, board.posts.count)
            XCTAssertTrue(UsaRules.sampleBoardPosts(board).allSatisfy { $0.boardId == board.boardId && $0.visibility == .public })
        }
    }

    func testBoardPinsShowRecentMessageCountsAndClusterWhenClose() {
        XCTAssertEqual(UsaRules.boardPinClusterRadius, 56)
        XCTAssertEqual(UsaRules.boardPinClusterMaxZoom, 13)
        XCTAssertEqual(UsaRules.recentMessageBadge(0), "0")
        XCTAssertEqual(UsaRules.recentMessageBadge(3), "3")
        XCTAssertEqual(UsaRules.recentMessageBadge(99), "99")
        XCTAssertEqual(UsaRules.recentMessageBadge(100), "99+")
        XCTAssertEqual(UsaRules.recentMessageBadge(1234), "99+")
        XCTAssertEqual(UsaRules.recentMessageBadge(-4), "0")
    }

    func testDefaultViewIsLocationOrUsaFallback() throws {
        let data = try loadData()
        let located = UsaRules.initialView(location: sf, contract: data.contract)
        XCTAssertEqual(located.centerLng, sf.lng, accuracy: 0)
        XCTAssertEqual(located.centerLat, sf.lat, accuracy: 0)
        XCTAssertEqual(located.zoom, 16, accuracy: 0)
        XCTAssertEqual(located.source, "location")
        let fallback = UsaRules.initialView(location: nil, contract: data.contract)
        XCTAssertEqual(fallback.centerLng, -98.5795, accuracy: 0)
        XCTAssertEqual(fallback.centerLat, 39.8283, accuracy: 0)
        XCTAssertEqual(fallback.zoom, 3.2, accuracy: 0)
        XCTAssertEqual(fallback.source, "usa")
        XCTAssertEqual(UsaRules.initialView(location: LatLng(lng: 200, lat: 10), contract: data.contract).source, "usa")
        XCTAssertFalse(UsaRules.isValidLocation(LatLng(lng: Double.nan, lat: 0)))
        XCTAssertFalse(UsaRules.isValidLocation(nil))
        XCTAssertTrue(UsaRules.isValidLocation(sf))
    }

    func testDrillLevelsFollowZoomThresholds() throws {
        let c = try loadData().contract
        XCTAssertEqual(UsaRules.levelForZoom(2.5, c), .country)
        XCTAssertEqual(UsaRules.levelForZoom(4.99, c), .country)
        XCTAssertEqual(UsaRules.levelForZoom(5.0, c), .state)
        XCTAssertEqual(UsaRules.levelForZoom(9.99, c), .state)
        XCTAssertEqual(UsaRules.levelForZoom(10.0, c), .city)
        XCTAssertEqual(UsaRules.levelForZoom(14.99, c), .city)
        XCTAssertEqual(UsaRules.levelForZoom(15.0, c), .address)
        XCTAssertEqual(UsaRules.levelForZoom(19.0, c), .address)
        XCTAssertEqual(UsaRules.drillNext(.country), .state)
        XCTAssertEqual(UsaRules.drillNext(.state), .city)
        XCTAssertEqual(UsaRules.drillNext(.city), .address)
        XCTAssertEqual(UsaRules.drillNext(.address), .address)
        XCTAssertEqual(UsaRules.clampZoom(0, c), 2.5, accuracy: 0)
        XCTAssertEqual(UsaRules.clampZoom(99, c), 19, accuracy: 0)
        XCTAssertEqual(UsaRules.clampZoom(Double.nan, c), 3.2, accuracy: 0)
    }

    func testDistanceAndBoardRadiusHoldAtTheBoundary() throws {
        let data = try loadData()
        let oakland = LatLng(lng: -122.2711, lat: 37.8044)
        let distance = UsaRules.haversineMeters(sf, oakland)
        XCTAssertTrue(distance > 12000 && distance < 14500)
        XCTAssertEqual(UsaRules.haversineMeters(sf, sf), 0, accuracy: 1e-6)
        XCTAssertTrue(UsaRules.withinRadius(sf, sf, radiusMeters: 150))
        let meterInLat = 1.0 / 111194.93
        XCTAssertTrue(UsaRules.canPostToBoard(user: LatLng(lng: sf.lng, lat: sf.lat + 149.9 * meterInLat), boardCenter: sf, radiusMeters: 150))
        XCTAssertFalse(UsaRules.canPostToBoard(user: LatLng(lng: sf.lng, lat: sf.lat + 150.1 * meterInLat), boardCenter: sf, radiusMeters: 150))
        XCTAssertFalse(UsaRules.canPostToBoard(user: nil, boardCenter: sf, radiusMeters: 150))
        XCTAssertFalse(UsaRules.canPostToBoard(user: oakland, boardCenter: sf, radiusMeters: data.contract.board.radiusMeters))
    }

    func testBoardCellsAreStableAndEveryPointPostsToItsOwnCell() throws {
        let data = try loadData()
        let cell = data.contract.board.cellDegrees
        XCTAssertEqual(UsaRules.boardIdFor(lng: -122.4194, lat: 37.7749, cellDegrees: cell), "b:-81613:25183")
        XCTAssertEqual(UsaRules.boardIdFor(lng: -122.4188, lat: 37.7751, cellDegrees: cell), "b:-81613:25183")
        let center = UsaRules.boardCenterFor(lng: -122.4194, lat: 37.7749, cellDegrees: cell)
        XCTAssertEqual(center.lng, (-81613 + 0.5) * cell, accuracy: 1e-12)
        XCTAssertEqual(center.lat, (25183 + 0.5) * cell, accuracy: 1e-12)
        XCTAssertLessThanOrEqual(UsaRules.haversineMeters(sf, center), 150)
        XCTAssertTrue(UsaRules.canPostToBoard(user: sf, boardCenter: center, radiusMeters: data.contract.board.radiusMeters))
        XCTAssertEqual(UsaRules.boardIdFor(lng: -122.4200, lat: 37.7749, cellDegrees: cell), "b:-81614:25183")
        XCTAssertTrue(UsaRules.isValidBoardId("b:-81613:25183"))
        XCTAssertTrue(UsaRules.isValidBoardId("b:0:0"))
        XCTAssertFalse(UsaRules.isValidBoardId("b:abc:1"))
        XCTAssertFalse(UsaRules.isValidBoardId("nope"))
        XCTAssertNil(UsaRules.parseBoardId("b:1"))
        let parsed = UsaRules.parseBoardId("b:-81613:25183")
        XCTAssertEqual(parsed?.x, -81613)
        XCTAssertEqual(parsed?.y, 25183)
        XCTAssertEqual(UsaRules.boardIdAtCell(0, 0), "b:0:0")
    }

    func testStateCityAndRestaurantLookupDrillsToAddress() throws {
        let data = try loadData()
        let sfState = UsaRules.stateAt(lng: sf.lng, lat: sf.lat, states: data.states).toOptional()
        XCTAssertEqual(sfState?.code, "CA")
        let nyc = LatLng(lng: -74.006, lat: 40.7128)
        XCTAssertEqual(UsaRules.stateAt(lng: nyc.lng, lat: nyc.lat, states: data.states).toOptional()?.code, "NY")
        XCTAssertNil(UsaRules.stateAt(lng: -140, lat: 10, states: data.states).toOptional())
        XCTAssertEqual(UsaRules.stateByCode("CA", states: data.states).toOptional()?.name, "California")
        XCTAssertNil(UsaRules.stateByCode("ZZ", states: data.states).toOptional())
        let city = UsaRules.nearestCity(lng: sf.lng, lat: sf.lat, stateCode: "CA", maxDegrees: 2, cities: data.cities).toOptional()
        XCTAssertEqual(city?.name, "San Francisco")
        XCTAssertEqual(city?.state, "CA")
        XCTAssertEqual(UsaRules.nearestCity(lng: nyc.lng, lat: nyc.lat, stateCode: "NY", maxDegrees: 2, cities: data.cities).toOptional()?.name, "New York")
        XCTAssertNil(UsaRules.nearestCity(lng: nyc.lng, lat: nyc.lat, stateCode: "CA", maxDegrees: 2, cities: data.cities).toOptional())
        let tartine = data.places.first { $0.id == "pl-tartine" }!
        XCTAssertEqual(UsaRules.nearestPlace(lng: tartine.lng, lat: tartine.lat, maxMeters: 150, places: data.places).toOptional()?.name, "Tartine Bakery")
        XCTAssertNil(UsaRules.nearestPlace(lng: -140, lat: 10, maxMeters: 150, places: data.places).toOptional())
        XCTAssertTrue(UsaRules.citiesInState("CA", cities: data.cities).allSatisfy { $0.state == "CA" })
        XCTAssertEqual(UsaRules.placesInState("CA", places: data.places).count, 6)
        XCTAssertEqual(UsaRules.placesInState("AZ", places: data.places).count, 1)
        let results = UsaRules.searchLocal("Tartine", data: data)
        XCTAssertFalse(results.isEmpty)
        XCTAssertEqual(results.first?.kind, "place")
        XCTAssertEqual(results.first?.stateCode, "CA")
        XCTAssertTrue(results.first?.label.contains("600 Guerrero St") ?? false)
        XCTAssertTrue(results.first?.address?.contains("San Francisco") ?? false)
        let cities = UsaRules.searchLocal("Austin", data: data)
        XCTAssertTrue(cities.contains { $0.kind == "city" && $0.city == "Austin" && $0.stateCode == "TX" })
        XCTAssertTrue(UsaRules.searchLocal("zzzz-no-match", data: data).isEmpty)
        if let state = sfState {
            let zoom = UsaRules.zoomForState(state, data.contract)
            XCTAssertGreaterThanOrEqual(zoom, data.contract.view.minZoom)
            XCTAssertLessThanOrEqual(zoom, data.contract.view.stateFitMaxZoom)
        }
    }

    func testPostValidationMirrorsLeanDraftRules() throws {
        let config = try loadData().contract
        func validate(_ kind: PostKind?, _ text: String, _ type: String? = nil, _ size: Int = 0) -> PostValidation {
            UsaRules.validatePost(PostDraft(kind: kind, text: text, mediaType: type, mediaSize: size), config)
        }
        XCTAssertFalse(validate(nil, "x").ok)
        XCTAssertFalse(validate(.note, "   ").ok)
        XCTAssertEqual(validate(.note, "").errors.first, "Write a short note.")
        XCTAssertFalse(validate(.note, String(repeating: "x", count: 281)).ok)
        XCTAssertTrue(validate(.note, String(repeating: "x", count: 280)).ok)
        XCTAssertTrue(validate(.note, "Tacos here").ok)
        XCTAssertFalse(validate(.snapshot, "pic").ok)
        XCTAssertEqual(validate(.snapshot, "pic").errors.first, "Choose a snapshot to post.")
        XCTAssertFalse(validate(.video, "clip").ok)
        XCTAssertEqual(validate(.video, "clip").errors.first, "Choose a video to post.")
        XCTAssertFalse(validate(.snapshot, "pic", "image/gif", 100).ok)
        XCTAssertTrue(validate(.snapshot, "pic", "image/jpeg", 100).ok)
        XCTAssertTrue(validate(.snapshot, "", "image/png", 5242880).ok)
        XCTAssertFalse(validate(.snapshot, "pic", "image/png", 5242881).ok)
        XCTAssertFalse(validate(.snapshot, "pic", "image/png", 0).ok)
        XCTAssertTrue(validate(.video, "", "video/mp4", 26214400).ok)
        XCTAssertFalse(validate(.video, "", "video/mp4", 26214401).ok)
        XCTAssertFalse(validate(.video, "", "video/avi", 100).ok)
        XCTAssertTrue(UsaRules.canAddPost(199, config))
        XCTAssertFalse(UsaRules.canAddPost(200, config))
        XCTAssertEqual(UsaRules.postKindForMime("image/webp", config), .snapshot)
        XCTAssertEqual(UsaRules.postKindForMime("video/quicktime", config), .video)
        XCTAssertNil(UsaRules.postKindForMime("text/html", config))
        XCTAssertEqual(UsaRules.mediaLimitFor(.snapshot, config), 5242880)
        XCTAssertEqual(UsaRules.mediaLimitFor(.video, config), 26214400)
    }

    func testBoardsCapAt200AndSeparateByCell() throws {
        let config = try loadData().contract
        let boardId = "b:-81613:25183"
        var posts: [BoardPost] = []
        for i in 0..<205 {
            posts = UsaRules.appendPost(posts, post("p-\(i)", boardId, 1000 + Int64(i)), config)
        }
        XCTAssertEqual(posts.count, 200)
        XCTAssertFalse(posts.contains { $0.id == "p-0" || $0.id == "p-4" })
        XCTAssertEqual(posts.first?.id, "p-204")
        let other = "b:-81614:25183"
        let merged = UsaRules.mergePosts(posts, [post("other", other, 5000)], config)
        XCTAssertEqual(UsaRules.postsForBoard(merged, boardId: boardId).count, 200)
        XCTAssertEqual(UsaRules.postsForBoard(merged, boardId: other).count, 1)
        let appended = UsaRules.appendPost(posts, post("p-205", boardId, 5000), config)
        XCTAssertEqual(appended.count, 200)
        XCTAssertEqual(appended.first?.id, "p-205")
        XCTAssertFalse(appended.contains { $0.id == "p-1" })
    }

    func testMergeIsCommutativeIdempotentAndKeepsTheNewestPost() throws {
        let config = try loadData().contract
        let a1 = post("a", "b:1:1", 10, "old")
        let a2 = post("a", "b:1:1", 20, "new")
        let b = post("b", "b:1:1", 15)
        let c = post("c", "b:1:1", 30)
        let left = [a1, b]
        let right = [a2, c]
        let m1 = UsaRules.mergePosts(left, right, config)
        let m2 = UsaRules.mergePosts(right, left, config)
        XCTAssertEqual(m1, m2)
        XCTAssertEqual(m1, UsaRules.mergePosts(m1, m1, config))
        XCTAssertEqual(m1, UsaRules.mergePosts(m1, right, config))
        XCTAssertEqual(m1.count, 3)
        XCTAssertEqual(m1.first?.id, "c")
        XCTAssertEqual(m1.first { $0.id == "a" }?.text, "new")
        XCTAssertEqual(UsaRules.pickNewerPost(a1, a2), a2)
        XCTAssertEqual(UsaRules.pickNewerPost(a2, a1), a2)
        let tieHigh = post("z", "b:1:1", 10)
        let tieLow = post("a", "b:1:1", 10)
        XCTAssertEqual(UsaRules.pickNewerPost(tieLow, tieHigh), tieHigh)
        XCTAssertEqual(UsaRules.pickNewerPost(tieHigh, tieLow), tieHigh)
        XCTAssertEqual(m1.map { $0.id }, ["c", "a", "b"])
        XCTAssertEqual(UsaRules.sortPostsNewestFirst([b, a1, c]).map { $0.id }, ["c", "b", "a"])
    }

    func testCleanPostAcceptsOnlyWellFormedPublicAndSealedPosts() throws {
        let config = try loadData().contract
        let boardId = "b:-81613:25183"
        let good = post("pub-1", boardId, 1767000000000, "Tacos here")
        XCTAssertEqual(UsaBoardJSON.cleanPost(UsaBoardJSON.postToDict(good), contract: config), good)
        var withExtra = UsaBoardJSON.postToDict(good)
        withExtra["extra"] = "ignored"
        var payload = withExtra["payload"] as! [String: Any]
        payload["admin"] = true
        withExtra["payload"] = payload
        let stripped = UsaBoardJSON.cleanPost(withExtra, contract: config)
        XCTAssertEqual(stripped, good)
        XCTAssertFalse(stripped?.text.contains("admin") ?? true)
        let snapshot = BoardPost(
            id: "pub-2",
            boardId: boardId,
            createdAt: 1767000001000,
            author: "Neighbor",
            visibility: .public,
            kind: .snapshot,
            text: "",
            media: MediaRef(id: "mabc123456", mime: "image/png", size: 1234)
        )
        XCTAssertEqual(UsaBoardJSON.cleanPost(UsaBoardJSON.postToDict(snapshot), contract: config), snapshot)
        let sealed = BoardPost(
            id: "zk-1",
            boardId: boardId,
            createdAt: 1767000002000,
            author: "Neighbor",
            visibility: .zk,
            envelope: ZkEnvelope(v: 1, kdf: "PBKDF2-SHA256", iterations: 210000, salt: "c2FsdA==", iv: "aXY=", ciphertext: "Y2lwaGVy")
        )
        XCTAssertEqual(UsaBoardJSON.cleanPost(UsaBoardJSON.postToDict(sealed), contract: config), sealed)
        var badEnvelope = UsaBoardJSON.postToDict(sealed)
        badEnvelope["payload"] = ["kind": "zk"]
        XCTAssertNil(UsaBoardJSON.cleanPost(badEnvelope, contract: config))
        var badBoard = UsaBoardJSON.postToDict(good)
        badBoard["boardId"] = "b:bad"
        XCTAssertNil(UsaBoardJSON.cleanPost(badBoard, contract: config))
        var emptyId = UsaBoardJSON.postToDict(good)
        emptyId["id"] = ""
        XCTAssertNil(UsaBoardJSON.cleanPost(emptyId, contract: config))
        XCTAssertNil(UsaBoardJSON.cleanPost(nil, contract: config))
        let rawPublic: [String: Any] = [
            "id": "x", "boardId": boardId, "createdAt": 5, "visibility": "public",
            "payload": ["kind": "bogus", "text": "x"]
        ]
        XCTAssertNil(UsaBoardJSON.cleanPost(rawPublic, contract: config))
        let id = UsaRules.makePostId(123456789)
        XCTAssertEqual(id.count, 16)
        XCTAssertTrue(id.allSatisfy { "0123456789abcdefghijklmnopqrstuvwxyz".contains($0) })
        XCTAssertEqual(id, UsaRules.makePostId(123456789))
        XCTAssertEqual(UsaRules.makePostId(0).count, 16)
    }

    func testBoardStateJSONParsesRelayResponse() throws {
        let config = try loadData().contract
        let boardId = "b:-81613:25183"
        let p1 = post("pub-1", boardId, 1767000000000, "Tacos here")
        let p2 = BoardPost(
            id: "zk-1", boardId: boardId, createdAt: 1767000001000, author: "Neighbor", visibility: .zk,
            envelope: ZkEnvelope(v: 1, kdf: "PBKDF2-SHA256", iterations: 210000, salt: "c2FsdA==", iv: "aXY=", ciphertext: "Y2lwaGVy")
        )
        let state = BoardState(version: 1, boardId: boardId, updatedAt: 99, posts: [p2, p1], transport: "local-mirror")
        let data = try JSONSerialization.data(withJSONObject: UsaBoardJSON.boardStateToDict(state), options: [])
        let parsed = UsaBoardJSON.boardState(from: data, boardId: boardId, contract: config)
        XCTAssertEqual(parsed, state)
        XCTAssertNil(UsaBoardJSON.boardState(from: Data("not json".utf8), boardId: boardId, contract: config))
        let empty = UsaBoardJSON.boardState(from: Data("{\"posts\":[{\"id\":\"\"}]}".utf8), boardId: boardId, contract: config)
        XCTAssertEqual(empty?.posts.count, 0)
        XCTAssertEqual(empty?.boardId, boardId)
    }

    func testZeroKnowledgeSealsPostAndMediaAndOpensOnlyWithPassphrase() throws {
        let config = try loadData().contract
        let payload = "{\"kind\":\"note\",\"text\":\"Secret taco spot\"}"
        let sealed = UsaZk.sealPayload(passphrase: "taco-night-2026", payloadJSON: payload, contract: config)
        let envelope: ZkEnvelope? = sealed.fold({ _ in nil }, { $0 })
        guard let env = envelope else { return XCTFail("sealing failed") }
        XCTAssertEqual(env.v, 1)
        XCTAssertEqual(env.kdf, "PBKDF2-SHA256")
        XCTAssertEqual(env.iterations, 210000)
        XCTAssertFalse(env.ciphertext.contains("Secret"))
        XCTAssertFalse(env.salt.isEmpty)
        XCTAssertFalse(env.iv.isEmpty)
        XCTAssertTrue(UsaRules.isZkEnvelope(env, config))
        let opened = UsaZk.openPayload(passphrase: "taco-night-2026", envelope: env, contract: config)
        let open: OpenPayload? = opened.fold({ _ in nil }, { $0 })
        XCTAssertEqual(open.flatMap { (try? JSONSerialization.jsonObject(with: Data($0.payloadJSON.utf8))) as? [String: Any] }?["text"] as? String, "Secret taco spot")
        let wrong = UsaZk.openPayload(passphrase: "wrong-passphrase", envelope: env, contract: config)
        XCTAssertNil(wrong.fold({ _ in nil }, { $0 }))
        let short = UsaZk.sealPayload(passphrase: "short", payloadJSON: payload, contract: config)
        XCTAssertNil(short.fold({ _ in nil }, { $0 }))
        guard let key = open?.key else { return XCTFail("missing key") }
        let media = Data([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 127, 255, 128])
        let encrypted: EncryptedBytes? = rightValue(UsaZk.encryptBytes(key, bytes: media, ivBytes: config.zk.ivBytes))
        guard let enc = encrypted else { return XCTFail("encryption failed") }
        XCTAssertNotEqual(enc.bytes, media)
        let decrypted: Data? = rightValue(UsaZk.decryptBytes(key, ivBase64: enc.iv, bytes: enc.bytes))
        XCTAssertEqual(decrypted, media)
    }

    func testSealedPostFromWebOpensOnIOSAndBack() throws {
        // Vector sealed by components/usa-map/web/zk.ts with passphrase taco-night-2026.
        let config = try loadData().contract
        let envelope = ZkEnvelope(
            v: 1,
            kdf: "PBKDF2-SHA256",
            iterations: 210000,
            salt: "nVptGwcCRW0dsXPIKGYBRw==",
            iv: "PQRzsCb+bz+DIQ3R",
            ciphertext: "BAjwUIGP2NH5bdyrbCb90hcYL1Ib8ZVpLyCMPQmgFSfm7XddKNBDqbvGTEz83BRszhpoAPHv42oIV54ymSVUfJk="
        )
        let opened = UsaZk.openPayload(passphrase: "taco-night-2026", envelope: envelope, contract: config)
        let open: OpenPayload? = opened.fold({ _ in nil }, { $0 })
        guard let payload = open, let json = (try? JSONSerialization.jsonObject(with: Data(payload.payloadJSON.utf8))) as? [String: Any] else {
            return XCTFail("web-sealed post did not open")
        }
        XCTAssertEqual(json["kind"] as? String, "note")
        XCTAssertEqual(json["text"] as? String, "Cross-platform taco note")
        let mediaBytes = Data(base64Encoded: "gdDIdwHGHKEOvDYvX3gCIECxk8af7mUFsshre0UhiYHNjKSG")!
        let media: Data? = rightValue(UsaZk.decryptBytes(payload.key, ivBase64: "0vtLNwG2QQj7/gU6", bytes: mediaBytes))
        XCTAssertEqual(media.flatMap { String(data: $0, encoding: .utf8) }, "binary-picture-bytes")

        let sealed = UsaZk.sealPayload(passphrase: "taco-night-2026", payloadJSON: "{\"kind\":\"note\",\"text\":\"From iOS\"}", contract: config)
        let iosEnvelope: ZkEnvelope? = sealed.fold({ _ in nil }, { $0 })
        guard let env = iosEnvelope else { return XCTFail("iOS sealing failed") }
        let parsed = UsaBoardJSON.envelopeFromDict(UsaBoardJSON.envelopeToDict(env))
        XCTAssertEqual(parsed, env)
        XCTAssertTrue(UsaRules.isZkEnvelope(parsed, config))
        let back: OpenPayload? = rightValue(UsaZk.openPayload(passphrase: "taco-night-2026", envelope: env, contract: config))
        let backJSON = back.flatMap { (try? JSONSerialization.jsonObject(with: Data($0.payloadJSON.utf8))) as? [String: Any] }
        XCTAssertEqual(backJSON?["text"] as? String, "From iOS")
    }

    func testSealedEnvelopeValidationRejectsBadFields() throws {
        let config = try loadData().contract
        let good = ZkEnvelope(v: 1, kdf: "PBKDF2-SHA256", iterations: 210000, salt: "c2FsdA==", iv: "aXY=", ciphertext: "Y2lwaGVy")
        XCTAssertTrue(UsaRules.isZkEnvelope(good, config))
        XCTAssertFalse(UsaRules.isZkEnvelope(nil, config))
        XCTAssertFalse(UsaRules.isZkEnvelope(ZkEnvelope(v: 2, kdf: good.kdf, iterations: good.iterations, salt: good.salt, iv: good.iv, ciphertext: good.ciphertext), config))
        XCTAssertFalse(UsaRules.isZkEnvelope(ZkEnvelope(v: 1, kdf: "scrypt", iterations: good.iterations, salt: good.salt, iv: good.iv, ciphertext: good.ciphertext), config))
        XCTAssertFalse(UsaRules.isZkEnvelope(ZkEnvelope(v: 1, kdf: good.kdf, iterations: 9999, salt: good.salt, iv: good.iv, ciphertext: good.ciphertext), config))
        XCTAssertFalse(UsaRules.isZkEnvelope(ZkEnvelope(v: 1, kdf: good.kdf, iterations: good.iterations, salt: "", iv: good.iv, ciphertext: good.ciphertext), config))
        XCTAssertFalse(UsaRules.isZkEnvelope(ZkEnvelope(v: 1, kdf: good.kdf, iterations: good.iterations, salt: good.salt, iv: "", ciphertext: good.ciphertext), config))
        XCTAssertFalse(UsaRules.isZkEnvelope(ZkEnvelope(v: 1, kdf: good.kdf, iterations: good.iterations, salt: good.salt, iv: good.iv, ciphertext: ""), config))
        let sealedPost = BoardPost(id: "zk", boardId: "b:1:1", createdAt: 1, author: "Neighbor", visibility: .zk, envelope: good)
        let publicPost = post("pub", "b:1:1", 1)
        XCTAssertTrue(UsaRules.isSealedPost(sealedPost))
        XCTAssertFalse(UsaRules.isSealedPost(publicPost))
        XCTAssertFalse(UsaRules.canReadPost(sealedPost, hasKey: false))
        XCTAssertTrue(UsaRules.canReadPost(sealedPost, hasKey: true))
        XCTAssertTrue(UsaRules.canReadPost(publicPost, hasKey: false))
    }

    func testMailboxRulesPriceSealForOwnerOnlyAndRejectOtherKeys() throws {
        let config = try loadData().contract
        XCTAssertEqual(config.mailbox.priceMicros, 1000)
        XCTAssertEqual(config.mailbox.currency, "USD")
        XCTAssertEqual(config.mailbox.periodDays, 30)
        XCTAssertEqual(config.mailbox.trialMicros, 50000)
        XCTAssertEqual(config.mailbox.keyAlg, "ECDH-P256")
        XCTAssertEqual(config.mailbox.kdf, "HKDF-SHA256")
        XCTAssertEqual(config.mailbox.cipher, "AES-256-GCM")
        XCTAssertEqual(config.mailbox.hkdfInfo, "foodienod-mailbox-v1")
        XCTAssertEqual(UsaRules.formatMicros(1000), "$0.001")
        XCTAssertEqual(UsaRules.formatMicros(50000), "$0.05")
        XCTAssertEqual(UsaRules.formatMicros(0), "$0")
        XCTAssertEqual(UsaRules.mailboxPriceText(config), "$0.001 / 30 days")
        let now: Int64 = 1_767_000_000_000
        XCTAssertTrue(UsaRules.mailboxActive(expiresAt: now + 1, now: now))
        XCTAssertFalse(UsaRules.mailboxActive(expiresAt: now, now: now))
        XCTAssertEqual(UsaRules.renewedExpiry(expiresAt: 0, now: now, periodDays: 30), now + 30 * 86_400_000)
        XCTAssertEqual(UsaRules.renewedExpiry(expiresAt: now + 5 * 86_400_000, now: now, periodDays: 30), now + 35 * 86_400_000)
        XCTAssertEqual(UsaRules.validMailboxName("  Sam’s   tips ", cfg: config), "Sam’s tips")
        XCTAssertNil(UsaRules.validMailboxName("", cfg: config))
        XCTAssertNil(UsaRules.validMailboxName(String(repeating: "x", count: 41), cfg: config))
        XCTAssertTrue(UsaRules.validateMailboxText("hi", cfg: config).ok)
        XCTAssertFalse(UsaRules.validateMailboxText(String(repeating: "x", count: 281), cfg: config).ok)

        guard let owner = rightValue(UsaZk.generateMailboxIdentity()),
              let other = rightValue(UsaZk.generateMailboxIdentity()) else {
            return XCTFail("Could not create mailbox identities")
        }
        XCTAssertTrue(UsaRules.isValidOwnerKey(owner.publicKey))
        XCTAssertTrue(UsaRules.isValidOwnerKey(other.publicKey))
        XCTAssertFalse(UsaRules.isValidOwnerKey("nope"))
        XCTAssertEqual(Data(base64Encoded: owner.publicKey)?.count, 65)
        XCTAssertNotEqual(owner.publicKey, other.publicKey)

        guard let prepared = rightValue(UsaZk.prepareMailboxSeal(ownerKeyBase64: owner.publicKey, contract: config)) else {
            return XCTFail("Could not prepare the mailbox seal")
        }
        let payload = "{\"kind\":\"video\",\"text\":\"Only for Sam\",\"media\":{\"id\":\"m12345678\",\"mime\":\"video/mp4\",\"size\":2048,\"iv\":\"abcd1234abcd1234\"}}"
        guard let envelope = rightValue(UsaZk.sealMailboxPayload(prepared, payloadJSON: payload, contract: config)) else {
            return XCTFail("Could not seal the mailbox payload")
        }
        XCTAssertFalse(envelope.ciphertext.contains("Only for Sam"))
        XCTAssertNotEqual(envelope.epk, owner.publicKey)
        let opened = rightValue(UsaZk.openMailboxEnvelope(identity: owner, envelope: envelope, contract: config))
        XCTAssertEqual(opened?.payloadJSON, payload)
        XCTAssertNil(rightValue(UsaZk.openMailboxEnvelope(identity: other, envelope: envelope, contract: config)))
        let tampered = MailboxEnvelope(
            v: envelope.v, alg: envelope.alg, kdf: envelope.kdf, cipher: envelope.cipher,
            epk: envelope.epk, salt: envelope.salt, iv: envelope.iv,
            ciphertext: String(envelope.ciphertext.dropLast(4)) + "AAAA"
        )
        XCTAssertNil(rightValue(UsaZk.openMailboxEnvelope(identity: owner, envelope: tampered, contract: config)))
        XCTAssertNil(rightValue(UsaZk.prepareMailboxSeal(ownerKeyBase64: "not-a-key", contract: config)))
        if let key = opened?.key {
            let encrypted = rightValue(UsaZk.encryptBytes(key, bytes: Data("hello image".utf8), ivBytes: config.zk.ivBytes))
            XCTAssertNotNil(encrypted)
            if let encrypted = encrypted {
                let plain = rightValue(UsaZk.decryptBytes(key, ivBase64: encrypted.iv, bytes: encrypted.bytes))
                XCTAssertEqual(plain.flatMap { String(data: $0, encoding: .utf8) }, "hello image")
            }
        } else {
            XCTFail("Mailbox open returned no key")
        }
    }

    func testMailboxBoardCenterFollowsTheBoardCell() throws {
        let config = try loadData().contract
        let sf = LatLng(lng: -122.4194, lat: 37.7749)
        let id = UsaRules.boardIdFor(lng: sf.lng, lat: sf.lat, cellDegrees: config.board.cellDegrees)
        guard let center = UsaRules.mailboxBoardCenter(boardId: id, cellDegrees: config.board.cellDegrees) else {
            return XCTFail("No cell center for the board")
        }
        XCTAssertTrue(UsaRules.canPostToBoard(user: sf, boardCenter: center, radiusMeters: config.board.radiusMeters))
        XCTAssertNil(UsaRules.mailboxBoardCenter(boardId: "not-a-board", cellDegrees: config.board.cellDegrees))
    }

}
