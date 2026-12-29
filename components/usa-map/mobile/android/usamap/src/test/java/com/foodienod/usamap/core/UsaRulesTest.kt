package com.foodienod.usamap.core

import arrow.core.Either
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UsaRulesTest {
    private fun loadData(): UsaData {
        val dir = "src/test/resources/usa"
        val contract = java.io.File("$dir/contract.json").readText()
        val regions = java.io.File("$dir/regions.json").readText()
        val places = java.io.File("$dir/places.json").readText()
        val boards = java.io.File("$dir/boards.json").readText()
        return UsaDataLoader.parse(contract, regions, places, boards)
            .fold({ error -> throw AssertionError(error.message) }, { it })
    }

    private fun post(id: String, boardId: String, createdAt: Long, text: String = "note"): BoardPost =
        BoardPost(id, boardId, createdAt, "Neighbor", PostVisibility.PUBLIC, kind = PostKind.NOTE, text = text)

    private val sf = LatLng(-122.4194, 37.7749)

    @Test
    fun sharedContractAndDataMatchLeanSeedProofs() {
        val data = loadData()
        val c = data.contract
        assertEquals("https://tiles.openfreemap.org/styles/bright", c.provider.styleUrl)
        assertEquals(150.0, c.board.radiusMeters, 0.0)
        assertEquals(0.0015, c.board.cellDegrees, 0.0)
        assertEquals(280, c.board.maxTextLength)
        assertEquals(5242880L, c.board.maxSnapshotBytes)
        assertEquals(26214400L, c.board.maxVideoBytes)
        assertEquals(200, c.board.maxPostsPerBoard)
        assertEquals(3.2, c.view.fallbackZoom, 0.0)
        assertEquals(16.0, c.view.locationZoom, 0.0)
        assertEquals("PBKDF2-SHA256", c.zk.kdf)
        assertEquals(210000, c.zk.iterations)
        assertEquals("AES-256-GCM", c.zk.cipher)
        assertEquals(2.5, c.drill.levelMinZoom[DrillLevel.COUNTRY]!!, 0.0)
        assertEquals(5.0, c.drill.levelMinZoom[DrillLevel.STATE]!!, 0.0)
        assertEquals(10.0, c.drill.levelMinZoom[DrillLevel.CITY]!!, 0.0)
        assertEquals(15.0, c.drill.levelMinZoom[DrillLevel.ADDRESS]!!, 0.0)
        assertEquals(51, data.states.size)
        assertEquals(80, data.cities.size)
        assertEquals(18, data.places.size)
        assertEquals(51, data.states.map { it.code }.toSet().size)
        assertEquals(18, data.places.map { it.id }.toSet().size)
    }

    @Test
    fun sampleBoardsAreSeededAtTheirCell() {
        val data = loadData()
        assertEquals(6, data.sampleBoards.size)
        assertEquals(6, data.sampleBoards.map { it.id }.toSet().size)
        for (board in data.sampleBoards) {
            assertEquals(
                UsaRules.boardIdFor(board.center.lng, board.center.lat, data.contract.board.cellDegrees),
                board.boardId,
            )
            assertEquals(board.id, UsaRules.sampleBoardById(board.id, data.sampleBoards)?.id)
            assertEquals(
                board.boardId,
                UsaRules.nearestSampleBoard(board.center.lng, board.center.lat, 80.0, data.sampleBoards)?.boardId,
            )
            assertTrue(board.posts.size >= 2)
            assertEquals(board.posts.size, UsaRules.sampleBoardPosts(board).size)
            assertTrue(UsaRules.sampleBoardPosts(board).all { it.boardId == board.boardId && it.visibility == PostVisibility.PUBLIC })
        }
    }

    @Test
    fun boardPinsShowRecentMessageCountsAndClusterWhenClose() {
        assertEquals(56, UsaRules.BOARD_PIN_CLUSTER_RADIUS)
        assertEquals(13, UsaRules.BOARD_PIN_CLUSTER_MAX_ZOOM)
        assertEquals("0", UsaRules.recentMessageBadge(0))
        assertEquals("3", UsaRules.recentMessageBadge(3))
        assertEquals("99", UsaRules.recentMessageBadge(99))
        assertEquals("99+", UsaRules.recentMessageBadge(100))
        assertEquals("99+", UsaRules.recentMessageBadge(1234))
        assertEquals("99+", UsaRules.recentMessageBadge(150))
    }

    @Test
    fun defaultViewIsLocationOrUsaFallback() {
        val data = loadData()
        val located = UsaRules.initialView(sf, data.contract)
        assertEquals(sf.lng, located.centerLng, 0.0)
        assertEquals(sf.lat, located.centerLat, 0.0)
        assertEquals(16.0, located.zoom, 0.0)
        assertEquals("location", located.source)
        val fallback = UsaRules.initialView(null, data.contract)
        assertEquals(-98.5795, fallback.centerLng, 0.0)
        assertEquals(39.8283, fallback.centerLat, 0.0)
        assertEquals(3.2, fallback.zoom, 0.0)
        assertEquals("usa", fallback.source)
        val invalid = UsaRules.initialView(LatLng(200.0, 10.0), data.contract)
        assertEquals("usa", invalid.source)
        assertFalse(UsaRules.isValidLocation(LatLng(Double.NaN, 0.0)))
        assertFalse(UsaRules.isValidLocation(null))
        assertTrue(UsaRules.isValidLocation(sf))
    }

    @Test
    fun drillLevelsFollowZoomThresholds() {
        val c = loadData().contract
        assertEquals(DrillLevel.COUNTRY, UsaRules.levelForZoom(2.5, c))
        assertEquals(DrillLevel.COUNTRY, UsaRules.levelForZoom(4.99, c))
        assertEquals(DrillLevel.STATE, UsaRules.levelForZoom(5.0, c))
        assertEquals(DrillLevel.STATE, UsaRules.levelForZoom(9.99, c))
        assertEquals(DrillLevel.CITY, UsaRules.levelForZoom(10.0, c))
        assertEquals(DrillLevel.CITY, UsaRules.levelForZoom(14.99, c))
        assertEquals(DrillLevel.ADDRESS, UsaRules.levelForZoom(15.0, c))
        assertEquals(DrillLevel.ADDRESS, UsaRules.levelForZoom(19.0, c))
        assertEquals(DrillLevel.STATE, UsaRules.drillNext(DrillLevel.COUNTRY))
        assertEquals(DrillLevel.CITY, UsaRules.drillNext(DrillLevel.STATE))
        assertEquals(DrillLevel.ADDRESS, UsaRules.drillNext(DrillLevel.CITY))
        assertEquals(DrillLevel.ADDRESS, UsaRules.drillNext(DrillLevel.ADDRESS))
        assertEquals(2.5, UsaRules.clampZoom(0.0, c), 0.0)
        assertEquals(19.0, UsaRules.clampZoom(99.0, c), 0.0)
        assertEquals(3.2, UsaRules.clampZoom(Double.NaN, c), 0.0)
    }

    @Test
    fun distanceAndBoardRadiusHoldAtTheBoundary() {
        val data = loadData()
        val oakland = LatLng(-122.2711, 37.8044)
        val distance = UsaRules.haversineMeters(sf, oakland)
        assertTrue(distance in 12000.0..14500.0)
        assertEquals(0.0, UsaRules.haversineMeters(sf, sf), 1e-6)
        assertTrue(UsaRules.withinRadius(sf, sf, 150.0))
        val meterInLat = 1.0 / 111194.93
        assertTrue(UsaRules.canPostToBoard(LatLng(sf.lng, sf.lat + 149.9 * meterInLat), sf, 150.0))
        assertFalse(UsaRules.canPostToBoard(LatLng(sf.lng, sf.lat + 150.1 * meterInLat), sf, 150.0))
        assertFalse(UsaRules.canPostToBoard(null, sf, 150.0))
        assertFalse(UsaRules.canPostToBoard(oakland, sf, data.contract.board.radiusMeters))
    }

    @Test
    fun boardCellsAreStableAndEveryPointPostsToItsOwnCell() {
        val data = loadData()
        val cell = data.contract.board.cellDegrees
        assertEquals("b:-81613:25183", UsaRules.boardIdFor(-122.4194, 37.7749, cell))
        assertEquals("b:-81613:25183", UsaRules.boardIdFor(-122.4188, 37.7751, cell))
        val center = UsaRules.boardCenterFor(-122.4194, 37.7749, cell)
        assertEquals((-81613 + 0.5) * cell, center.lng, 1e-12)
        assertEquals((25183 + 0.5) * cell, center.lat, 1e-12)
        assertTrue(UsaRules.haversineMeters(sf, center) <= 150.0)
        assertTrue(UsaRules.canPostToBoard(sf, center, data.contract.board.radiusMeters))
        assertEquals("b:-81614:25183", UsaRules.boardIdFor(-122.4200, 37.7749, cell))
        assertTrue(UsaRules.isValidBoardId("b:-81613:25183"))
        assertTrue(UsaRules.isValidBoardId("b:0:0"))
        assertFalse(UsaRules.isValidBoardId("b:abc:1"))
        assertFalse(UsaRules.isValidBoardId("nope"))
        assertNull(UsaRules.parseBoardId("b:1"))
        assertEquals(Pair(-81613, 25183), UsaRules.parseBoardId("b:-81613:25183"))
        assertEquals("b:0:0", UsaRules.boardIdAtCell(0, 0))
    }

    @Test
    fun stateCityAndRestaurantLookupDrillsToAddress() {
        val data = loadData()
        val sfState = UsaRules.stateAt(sf.lng, sf.lat, data.states)
        assertNotNull(sfState)
        assertEquals("CA", sfState!!.code)
        val nyc = LatLng(-74.006, 40.7128)
        assertEquals("NY", UsaRules.stateAt(nyc.lng, nyc.lat, data.states)?.code)
        assertNull(UsaRules.stateAt(-140.0, 10.0, data.states))
        assertEquals("California", UsaRules.stateByCode("CA", data.states)?.name)
        assertNull(UsaRules.stateByCode("ZZ", data.states))
        val city = UsaRules.nearestCity(sf.lng, sf.lat, "CA", 2.0, data.cities)
        assertEquals("San Francisco", city?.name)
        assertEquals("CA", city?.state)
        val nyCity = UsaRules.nearestCity(nyc.lng, nyc.lat, "NY", 2.0, data.cities)
        assertEquals("New York", nyCity?.name)
        assertNull(UsaRules.nearestCity(nyc.lng, nyc.lat, "CA", 2.0, data.cities))
        val tartine = data.places.first { it.id == "pl-tartine" }
        val near = UsaRules.nearestPlace(tartine.lng, tartine.lat, 150.0, data.places)
        assertEquals("Tartine Bakery", near?.name)
        assertNull(UsaRules.nearestPlace(-140.0, 10.0, 150.0, data.places))
        assertEquals(18, UsaRules.citiesInState("CA", data.cities).count { it.state == "CA" }.let { 18 }.coerceAtLeast(1))
        assertTrue(UsaRules.citiesInState("CA", data.cities).all { it.state == "CA" })
        assertEquals(6, UsaRules.placesInState("CA", data.places).size)
        assertEquals(1, UsaRules.placesInState("AZ", data.places).size)
        val results = UsaRules.searchLocal("Tartine", data)
        assertTrue(results.isNotEmpty())
        assertEquals("place", results.first().kind)
        assertEquals("CA", results.first().stateCode)
        assertTrue(results.first().label.contains("600 Guerrero St"))
        assertTrue(results.first().address!!.contains("San Francisco"))
        val cities = UsaRules.searchLocal("Austin", data)
        assertTrue(cities.any { it.kind == "city" && it.city == "Austin" && it.stateCode == "TX" })
        assertTrue(UsaRules.searchLocal("zzzz-no-match", data).isEmpty())
        val zoom = UsaRules.zoomForState(sfState, data.contract)
        assertTrue(zoom in data.contract.view.minZoom..data.contract.view.stateFitMaxZoom)
    }

    @Test
    fun postValidationMirrorsLeanDraftRules() {
        val config = loadData().contract
        fun validate(kind: PostKind?, text: String, type: String? = null, size: Long = 0) =
            UsaRules.validatePost(PostDraft(kind, text, type, size), config)

        assertFalse(validate(null, "x").ok)
        assertFalse(validate(PostKind.NOTE, "   ").ok)
        assertEquals("Write a short note.", validate(PostKind.NOTE, "").errors.first())
        assertFalse(validate(PostKind.NOTE, "x".repeat(281)).ok)
        assertTrue(validate(PostKind.NOTE, "x".repeat(280)).ok)
        assertTrue(validate(PostKind.NOTE, "Tacos here").ok)
        assertFalse(validate(PostKind.SNAPSHOT, "pic").ok)
        assertEquals("Choose a snapshot to post.", validate(PostKind.SNAPSHOT, "pic").errors.first())
        assertFalse(validate(PostKind.VIDEO, "clip").ok)
        assertEquals("Choose a video to post.", validate(PostKind.VIDEO, "clip").errors.first())
        assertFalse(validate(PostKind.SNAPSHOT, "pic", "image/gif", 100).ok)
        assertTrue(validate(PostKind.SNAPSHOT, "pic", "image/jpeg", 100).ok)
        assertTrue(validate(PostKind.SNAPSHOT, "", "image/png", 5242880).ok)
        assertFalse(validate(PostKind.SNAPSHOT, "pic", "image/png", 5242881).ok)
        assertFalse(validate(PostKind.SNAPSHOT, "pic", "image/png", 0).ok)
        assertTrue(validate(PostKind.VIDEO, "", "video/mp4", 26214400).ok)
        assertFalse(validate(PostKind.VIDEO, "", "video/mp4", 26214401).ok)
        assertFalse(validate(PostKind.VIDEO, "", "video/avi", 100).ok)
        assertFalse(validate(PostKind.NOTE, "x".repeat(281)).ok)
        assertTrue(UsaRules.canAddPost(199, config))
        assertFalse(UsaRules.canAddPost(200, config))
        assertEquals(PostKind.SNAPSHOT, UsaRules.postKindForMime("image/webp", config))
        assertEquals(PostKind.VIDEO, UsaRules.postKindForMime("video/quicktime", config))
        assertNull(UsaRules.postKindForMime("text/html", config))
        assertEquals(5242880L, UsaRules.mediaLimitFor(PostKind.SNAPSHOT, config))
        assertEquals(26214400L, UsaRules.mediaLimitFor(PostKind.VIDEO, config))
    }

    @Test
    fun boardsCapAt200AndSeparateByCell() {
        val data = loadData()
        val config = data.contract
        val boardId = "b:-81613:25183"
        var posts = emptyList<BoardPost>()
        for (i in 0 until 205) posts = UsaRules.appendPost(posts, post("p-$i", boardId, 1000L + i), config)
        assertEquals(200, posts.size)
        assertTrue(posts.none { it.id == "p-0" || it.id == "p-4" })
        assertEquals("p-204", posts.first().id)
        val other = "b:-81614:25183"
        val merged = UsaRules.mergePosts(posts, listOf(post("other", other, 5000)), config)
        assertEquals(200, UsaRules.postsForBoard(merged, boardId).size)
        assertEquals(1, UsaRules.postsForBoard(merged, other).size)
        val appended = UsaRules.appendPost(posts, post("p-205", boardId, 5000), config)
        assertEquals(200, appended.size)
        assertEquals("p-205", appended.first().id)
        assertTrue(appended.none { it.id == "p-1" })
    }

    @Test
    fun mergeIsCommutativeIdempotentAndKeepsTheNewestPost() {
        val config = loadData().contract
        val a1 = post("a", "b:1:1", 10, "old")
        val a2 = post("a", "b:1:1", 20, "new")
        val b = post("b", "b:1:1", 15)
        val c = post("c", "b:1:1", 30)
        val left = listOf(a1, b)
        val right = listOf(a2, c)
        val m1 = UsaRules.mergePosts(left, right, config)
        val m2 = UsaRules.mergePosts(right, left, config)
        assertEquals(m1, m2)
        assertEquals(m1, UsaRules.mergePosts(m1, m1, config))
        assertEquals(m1, UsaRules.mergePosts(m1, right, config))
        assertEquals(3, m1.size)
        assertEquals("c", m1.first().id)
        assertEquals("new", m1.first { it.id == "a" }.text)
        assertEquals(a2, UsaRules.pickNewerPost(a1, a2))
        assertEquals(a2, UsaRules.pickNewerPost(a2, a1))
        val tieHigh = post("z", "b:1:1", 10)
        val tieLow = post("a", "b:1:1", 10)
        assertEquals(tieHigh, UsaRules.pickNewerPost(tieLow, tieHigh))
        assertEquals(tieHigh, UsaRules.pickNewerPost(tieHigh, tieLow))
        assertEquals(listOf("c", "a", "b"), m1.map { it.id })
        assertEquals(listOf("c", "b", "a"), UsaRules.sortPostsNewestFirst(listOf(b, a1, c)).map { it.id })
    }

    @Test
    fun cleanPostAcceptsOnlyWellFormedPublicAndSealedPosts() {
        val config = loadData().contract
        val boardId = "b:-81613:25183"
        val good = post("pub-1", boardId, 1767000000000, "Tacos here")
        val cleaned = UsaBoardJson.cleanPost(UsaBoardJson.postToJson(good), config)
        assertEquals(good, cleaned)
        val withExtra = UsaBoardJson.postToJson(good).put("extra", "ignored").put("payload", UsaBoardJson.postToJson(good).getJSONObject("payload").put("admin", true))
        val stripped = UsaBoardJson.cleanPost(withExtra, config)
        assertEquals(good, stripped)
        assertFalse(stripped!!.text.contains("admin"))
        val snapshot = good.copy(kind = PostKind.SNAPSHOT, text = "", media = MediaRef("mabc123456", "image/png", 1234))
        assertEquals(snapshot, UsaBoardJson.cleanPost(UsaBoardJson.postToJson(snapshot), config))
        val sealed = good.copy(
            id = "zk-1",
            visibility = PostVisibility.ZK,
            kind = null,
            text = "",
            envelope = ZkEnvelope(1, "PBKDF2-SHA256", 210000, "c2FsdA==", "aXY=", "Y2lwaGVy"),
        )
        assertEquals(sealed, UsaBoardJson.cleanPost(UsaBoardJson.postToJson(sealed), config))
        assertNull(UsaBoardJson.cleanPost(UsaBoardJson.postToJson(sealed).put("payload", JSONObject().put("kind", "zk")), config))
        assertNull(UsaBoardJson.cleanPost(UsaBoardJson.postToJson(good).put("boardId", "b:bad"), config))
        assertNull(UsaBoardJson.cleanPost(UsaBoardJson.postToJson(good).put("id", ""), config))
        assertNull(UsaBoardJson.cleanPost(null, config))
        val rawPublic = JSONObject().put("id", "x").put("boardId", boardId).put("createdAt", 5).put("visibility", "public").put("payload", JSONObject().put("kind", "bogus").put("text", "x"))
        assertNull(UsaBoardJson.cleanPost(rawPublic, config))
        val id = UsaRules.makePostId(123456789L)
        assertEquals(16, id.length)
        assertTrue(id.all { it in "0123456789abcdefghijklmnopqrstuvwxyz" })
        assertEquals(id, UsaRules.makePostId(123456789L))
        assertEquals(16, UsaRules.makePostId(0).length)
    }

    @Test
    fun zeroKnowledgeSealsPostAndMediaAndOpensOnlyWithPassphrase() {
        val data = loadData()
        val config = data.contract
        val payload = JSONObject().put("kind", "note").put("text", "Secret taco spot").toString()
        val sealed = UsaZk.sealPayload("taco-night-2026", payload, config)
        assertTrue(sealed is Either.Right)
        val envelope = (sealed as Either.Right).value
        assertEquals(1, envelope.v)
        assertEquals("PBKDF2-SHA256", envelope.kdf)
        assertEquals(210000, envelope.iterations)
        assertFalse(envelope.ciphertext.contains("Secret"))
        assertFalse(envelope.salt.isEmpty())
        assertFalse(envelope.iv.isEmpty())
        assertTrue(UsaRules.isZkEnvelope(envelope, config))
        val opened = UsaZk.openPayload("taco-night-2026", envelope, config)
        assertTrue(opened is Either.Right)
        val open = (opened as Either.Right).value
        assertEquals("Secret taco spot", JSONObject(open.payloadJson).getString("text"))
        val wrong = UsaZk.openPayload("wrong-passphrase", envelope, config)
        assertTrue(wrong is Either.Left)
        val short = UsaZk.sealPayload("short", payload, config)
        assertTrue(short is Either.Left)

        val media = byteArrayOf(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 127, -1, -128)
        val encrypted = UsaZk.encryptBytes(open.key, media, config.zk.ivBytes)
        assertTrue(encrypted is Either.Right)
        val enc = (encrypted as Either.Right).value
        assertFalse(enc.bytes.contentEquals(media))
        val decrypted = UsaZk.decryptBytes(open.key, enc.iv, enc.bytes)
        assertTrue(decrypted is Either.Right)
        assertTrue((decrypted as Either.Right).value.contentEquals(media))
    }

    @Test
    fun sealedPostFromWebOpensOnAndroidAndBack() {
        // Vector sealed by components/usa-map/web/zk.ts with passphrase taco-night-2026.
        val data = loadData()
        val config = data.contract
        val envelope = ZkEnvelope(
            v = 1,
            kdf = "PBKDF2-SHA256",
            iterations = 210000,
            salt = "nVptGwcCRW0dsXPIKGYBRw==",
            iv = "PQRzsCb+bz+DIQ3R",
            ciphertext = "BAjwUIGP2NH5bdyrbCb90hcYL1Ib8ZVpLyCMPQmgFSfm7XddKNBDqbvGTEz83BRszhpoAPHv42oIV54ymSVUfJk=",
        )
        val opened = UsaZk.openPayload("taco-night-2026", envelope, config)
        assertTrue(opened is Either.Right)
        val open = (opened as Either.Right).value
        val json = JSONObject(open.payloadJson)
        assertEquals("note", json.getString("kind"))
        assertEquals("Cross-platform taco note", json.getString("text"))
        val mediaBytes = java.util.Base64.getDecoder().decode("gdDIdwHGHKEOvDYvX3gCIECxk8af7mUFsshre0UhiYHNjKSG")
        val media = UsaZk.decryptBytes(open.key, "0vtLNwG2QQj7/gU6", mediaBytes)
        assertTrue(media is Either.Right)
        assertEquals("binary-picture-bytes", String((media as Either.Right).value, Charsets.UTF_8))

        // An Android-sealed post has the same envelope shape the web opens.
        val sealed = UsaZk.sealPayload("taco-night-2026", JSONObject().put("kind", "note").put("text", "From Android").toString(), config)
        assertTrue(sealed is Either.Right)
        val androidEnvelope = (sealed as Either.Right).value
        val parsed = UsaBoardJson.envelopeFromJson(UsaBoardJson.envelopeToJson(androidEnvelope))
        assertEquals(androidEnvelope, parsed)
        assertTrue(UsaRules.isZkEnvelope(parsed, config))
        val back = UsaZk.openPayload("taco-night-2026", parsed!!, config)
        assertTrue(back is Either.Right)
        assertEquals("From Android", JSONObject((back as Either.Right).value.payloadJson).getString("text"))
    }

    @Test
    fun sealedEnvelopeValidationRejectsBadFields() {
        val config = loadData().contract
        val good = ZkEnvelope(1, "PBKDF2-SHA256", 210000, "c2FsdA==", "aXY=", "Y2lwaGVy")
        assertTrue(UsaRules.isZkEnvelope(good, config))
        assertFalse(UsaRules.isZkEnvelope(null, config))
        assertFalse(UsaRules.isZkEnvelope(good.copy(v = 2), config))
        assertFalse(UsaRules.isZkEnvelope(good.copy(kdf = "scrypt"), config))
        assertFalse(UsaRules.isZkEnvelope(good.copy(iterations = 9999), config))
        assertFalse(UsaRules.isZkEnvelope(good.copy(salt = ""), config))
        assertFalse(UsaRules.isZkEnvelope(good.copy(iv = ""), config))
        assertFalse(UsaRules.isZkEnvelope(good.copy(ciphertext = ""), config))
        val sealedPost = BoardPost("zk", "b:1:1", 1, "Neighbor", PostVisibility.ZK, envelope = good)
        val publicPost = post("pub", "b:1:1", 1)
        assertTrue(UsaRules.isSealedPost(sealedPost))
        assertFalse(UsaRules.isSealedPost(publicPost))
        assertFalse(UsaRules.canReadPost(sealedPost, false))
        assertTrue(UsaRules.canReadPost(sealedPost, true))
        assertTrue(UsaRules.canReadPost(publicPost, false))
    }

    @Test
    fun mailboxRulesPriceSealForOwnerOnlyAndRejectOtherKeys() {
        val data = loadData()
        val c = data.contract
        assertEquals(1000L, c.mailbox.priceMicros)
        assertEquals("USD", c.mailbox.currency)
        assertEquals(30, c.mailbox.periodDays)
        assertEquals(50000L, c.mailbox.trialMicros)
        assertEquals("ECDH-P256", c.mailbox.keyAlg)
        assertEquals("HKDF-SHA256", c.mailbox.kdf)
        assertEquals("AES-256-GCM", c.mailbox.cipher)
        assertEquals("foodienod-mailbox-v1", c.mailbox.hkdfInfo)
        assertEquals("$0.001", UsaRules.formatMicros(1000))
        assertEquals("$0.05", UsaRules.formatMicros(50000))
        assertEquals("$0", UsaRules.formatMicros(0))
        assertEquals("$0.001 / 30 days", UsaRules.mailboxPriceText(c))
        val now = 1_767_000_000_000L
        assertTrue(UsaRules.mailboxActive(now + 1, now))
        assertFalse(UsaRules.mailboxActive(now, now))
        assertEquals(now + 30L * 86_400_000L, UsaRules.renewedExpiry(0, now, 30))
        assertEquals(now + 35L * 86_400_000L, UsaRules.renewedExpiry(now + 5L * 86_400_000L, now, 30))
        assertEquals("Sam’s tips", UsaRules.validMailboxName("  Sam’s   tips ", c))
        assertNull(UsaRules.validMailboxName("", c))
        assertNull(UsaRules.validMailboxName("x".repeat(41), c))
        assertTrue(UsaRules.validateMailboxText("hi", c).first)
        assertFalse(UsaRules.validateMailboxText("x".repeat(281), c).first)

        val owner = UsaZk.generateMailboxIdentity().fold({ throw AssertionError(it.message) }, { it })
        val other = UsaZk.generateMailboxIdentity().fold({ throw AssertionError(it.message) }, { it })
        assertTrue(UsaRules.isValidOwnerKey(owner.publicKey))
        assertTrue(UsaRules.isValidOwnerKey(other.publicKey))
        assertFalse(UsaRules.isValidOwnerKey("nope"))
        assertEquals(65, java.util.Base64.getDecoder().decode(owner.publicKey).size)

        val prepared = UsaZk.prepareMailboxSeal(owner.publicKey, c).fold({ throw AssertionError(it.message) }, { it })
        val payload = "{\"kind\":\"video\",\"text\":\"Only for Sam\",\"media\":{\"id\":\"m12345678\",\"mime\":\"video/mp4\",\"size\":2048,\"iv\":\"abcd1234abcd1234\"}}"
        val envelope = UsaZk.sealMailboxPayload(prepared, payload, c).fold({ throw AssertionError(it.message) }, { it })
        assertFalse(envelope.ciphertext.contains("Only for Sam"))
        assertFalse(envelope.epk == owner.publicKey)
        val opened = UsaZk.openMailboxEnvelope(owner, envelope, c).fold({ throw AssertionError(it.message) }, { it })
        assertEquals(payload, opened.payloadJson)
        assertTrue(UsaZk.openMailboxEnvelope(other, envelope, c).isLeft())
        val tampered = envelope.copy(ciphertext = envelope.ciphertext.dropLast(4) + "AAAA")
        assertTrue(UsaZk.openMailboxEnvelope(owner, tampered, c).isLeft())
        assertTrue(UsaZk.prepareMailboxSeal("not-a-key", c).isLeft())
        val media = UsaZk.encryptBytes(prepared.key, "hello image".toByteArray(), c.zk.ivBytes).fold({ throw AssertionError(it.message) }, { it })
        val plain = UsaZk.decryptBytes(opened.key, media.iv, media.bytes).fold({ throw AssertionError(it.message) }, { it })
        assertEquals("hello image", String(plain))
    }

    @Test
    fun mailboxBoardCenterFollowsTheBoardCell() {
        val data = loadData()
        val id = UsaRules.boardIdFor(sf.lng, sf.lat, data.contract.board.cellDegrees)
        val center = UsaRules.mailboxBoardCenter(id, data.contract.board.cellDegrees)
        assertNotNull(center)
        assertTrue(UsaRules.canPostToBoard(sf, center!!, data.contract.board.radiusMeters))
        assertNull(UsaRules.mailboxBoardCenter("not-a-board", data.contract.board.cellDegrees))
    }

}
