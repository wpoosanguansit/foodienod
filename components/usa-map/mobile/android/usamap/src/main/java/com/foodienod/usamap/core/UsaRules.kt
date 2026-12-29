package com.foodienod.usamap.core

import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Pure rules for the USA map and location boards. Mirrors
 * proofs/UsaMap.lean and components/usa-map/web/rules.ts. No Android, network,
 * or crypto calls live here.
 */
object UsaRules {
    const val EARTH_RADIUS_METERS = 6371008.8

    private fun toRad(deg: Double): Double = deg * Math.PI / 180.0

    fun haversineMeters(a: LatLng, b: LatLng): Double {
        val dLat = toRad(b.lat - a.lat)
        val dLng = toRad(b.lng - a.lng)
        val lat1 = toRad(a.lat)
        val lat2 = toRad(b.lat)
        val h = sin(dLat / 2) * sin(dLat / 2) + cos(lat1) * cos(lat2) * sin(dLng / 2) * sin(dLng / 2)
        return 2 * EARTH_RADIUS_METERS * asin(min(1.0, sqrt(h)))
    }

    fun withinRadius(a: LatLng, b: LatLng, radiusMeters: Double): Boolean = haversineMeters(a, b) <= radiusMeters

    fun canPostToBoard(user: LatLng?, boardCenter: LatLng, radiusMeters: Double): Boolean =
        user != null && withinRadius(user, boardCenter, radiusMeters)

    fun boardCellFor(lng: Double, lat: Double, cellDegrees: Double): Pair<Int, Int> =
        Pair(floor(lng / cellDegrees).toInt(), floor(lat / cellDegrees).toInt())

    fun boardIdAtCell(x: Int, y: Int): String = "b:$x:$y"

    fun boardIdFor(lng: Double, lat: Double, cellDegrees: Double): String {
        val cell = boardCellFor(lng, lat, cellDegrees)
        return boardIdAtCell(cell.first, cell.second)
    }

    fun boardCenterFor(lng: Double, lat: Double, cellDegrees: Double): LatLng {
        val cell = boardCellFor(lng, lat, cellDegrees)
        return boardCenterAtCell(cell.first, cell.second, cellDegrees)
    }

    fun boardCenterAtCell(x: Int, y: Int, cellDegrees: Double): LatLng =
        LatLng((x + 0.5) * cellDegrees, (y + 0.5) * cellDegrees)

    private val BOARD_ID = Regex("^b:(-?\\d+):(-?\\d+)$")

    fun parseBoardId(id: String): Pair<Int, Int>? {
        val match = BOARD_ID.matchEntire(id) ?: return null
        val x = match.groupValues[1].toIntOrNull() ?: return null
        val y = match.groupValues[2].toIntOrNull() ?: return null
        return Pair(x, y)
    }

    fun isValidBoardId(id: String): Boolean = parseBoardId(id) != null

    fun clampZoom(zoom: Double, contract: UsaContract): Double {
        if (!zoom.isFinite()) return contract.view.fallbackZoom
        return min(contract.view.maxZoom, max(contract.view.minZoom, zoom))
    }

    fun levelForZoom(zoom: Double, contract: UsaContract): DrillLevel {
        val min = contract.drill.levelMinZoom
        if (zoom < (min[DrillLevel.STATE] ?: 5.0)) return DrillLevel.COUNTRY
        if (zoom < (min[DrillLevel.CITY] ?: 10.0)) return DrillLevel.STATE
        if (zoom < (min[DrillLevel.ADDRESS] ?: 15.0)) return DrillLevel.CITY
        return DrillLevel.ADDRESS
    }

    fun drillNext(level: DrillLevel): DrillLevel {
        val order = DrillLevel.entries
        return order[min(order.size - 1, level.ordinal + 1)]
    }

    fun isValidLocation(location: LatLng?): Boolean {
        if (location == null) return false
        return location.lng.isFinite() && location.lat.isFinite() &&
            location.lng >= -180.0 && location.lng <= 180.0 &&
            location.lat >= -90.0 && location.lat <= 90.0
    }

    /** Default view: the user's current location when known, else the USA. */
    fun initialView(location: LatLng?, contract: UsaContract): InitialView {
        if (isValidLocation(location) && location != null) {
            return InitialView(location.lng, location.lat, contract.view.locationZoom, "location")
        }
        return InitialView(
            contract.view.fallbackCenterLng,
            contract.view.fallbackCenterLat,
            contract.view.fallbackZoom,
            "usa",
        )
    }

    fun stateAt(lng: Double, lat: Double, states: List<StateRegion>): StateRegion? {
        for (state in states) {
            val b = state.bounds
            if (lng >= b.west && lng <= b.east && lat >= b.south && lat <= b.north) return state
        }
        return null
    }

    fun stateByCode(code: String, states: List<StateRegion>): StateRegion? =
        states.firstOrNull { it.code == code }

    fun nearestCity(
        lng: Double,
        lat: Double,
        stateCode: String,
        maxDegrees: Double,
        cities: List<City>,
    ): City? {
        var best: City? = null
        var bestScore = Double.POSITIVE_INFINITY
        for (city in cities) {
            if (stateCode.isNotEmpty() && city.state != stateCode) continue
            val score = haversineMeters(LatLng(lng, lat), LatLng(city.lng, city.lat))
            if (score < bestScore) {
                bestScore = score
                best = city
            }
        }
        val found = best ?: return null
        val maxMeters = maxDegrees * Math.PI * EARTH_RADIUS_METERS / 180.0
        return if (bestScore <= maxMeters) found else null
    }

    fun sampleBoardById(id: String, boards: List<SampleBoard>): SampleBoard? =
        boards.firstOrNull { it.id == id || it.boardId == id }

    /** Seed posts of a sample board in board wire shape. */
    fun sampleBoardPosts(board: SampleBoard): List<BoardPost> =
        board.posts.map { post ->
            BoardPost(
                id = post.id,
                boardId = board.boardId,
                createdAt = post.createdAt,
                author = post.author,
                visibility = PostVisibility.PUBLIC,
                kind = PostKind.NOTE,
                text = post.text,
            )
        }

    fun nearestSampleBoard(lng: Double, lat: Double, maxMeters: Double, boards: List<SampleBoard>): SampleBoard? {
        var best: SampleBoard? = null
        var bestScore = maxMeters
        for (board in boards) {
            val distance = haversineMeters(LatLng(lng, lat), board.center)
            if (distance <= bestScore) {
                bestScore = distance
                best = board
            }
        }
        return best
    }

    fun nearestPlace(lng: Double, lat: Double, maxMeters: Double, places: List<Place>): Place? {
        var best: Place? = null
        var bestScore = maxMeters
        for (place in places) {
            val distance = haversineMeters(LatLng(lng, lat), LatLng(place.lng, place.lat))
            if (distance <= bestScore) {
                bestScore = distance
                best = place
            }
        }
        return best
    }

    fun citiesInState(stateCode: String, cities: List<City>): List<City> =
        cities.filter { it.state == stateCode }

    fun placesInState(stateCode: String, places: List<Place>): List<Place> =
        places.filter { it.state == stateCode }

    /** Local place and city search. Street addresses use the online geocoder. */
    fun searchLocal(query: String, data: UsaData): List<PlaceSearchResult> {
        val needle = query.trim().lowercase()
        if (needle.isEmpty()) return emptyList()
        val results = ArrayList<PlaceSearchResult>()
        for (place in data.places) {
            val haystack = "${place.name} ${place.category} ${place.address} ${place.city} ${place.state}".lowercase()
            if (haystack.contains(needle)) {
                results.add(
                    PlaceSearchResult(
                        label = "${place.name} — ${place.address}, ${place.city}, ${place.state}",
                        lng = place.lng,
                        lat = place.lat,
                        kind = "place",
                        placeId = place.id,
                        stateCode = place.state,
                        city = place.city,
                        address = "${place.address}, ${place.city}, ${place.state}",
                    ),
                )
            }
        }
        for (city in data.cities) {
            val haystack = "${city.name} ${city.state}".lowercase()
            if (haystack.contains(needle)) {
                results.add(
                    PlaceSearchResult(
                        label = "${city.name}, ${city.state}",
                        lng = city.lng,
                        lat = city.lat,
                        kind = "city",
                        placeId = null,
                        stateCode = city.state,
                        city = city.name,
                        address = null,
                    ),
                )
            }
        }
        return results.take(8)
    }

    fun zoomForState(state: StateRegion, contract: UsaContract): Double {
        val span = max(state.bounds.east - state.bounds.west, state.bounds.north - state.bounds.south)
        val zoom = log2(360.0 / max(span, 0.2)) - 1.35
        return clampZoom(min(contract.view.stateFitMaxZoom, zoom), contract)
    }

    fun postKindForMime(mime: String, contract: UsaContract): PostKind? {
        val value = mime.lowercase()
        if (value in contract.board.allowedImageTypes) return PostKind.SNAPSHOT
        if (value in contract.board.allowedVideoTypes) return PostKind.VIDEO
        return null
    }

    fun mediaLimitFor(kind: PostKind, contract: UsaContract): Long =
        if (kind == PostKind.SNAPSHOT) contract.board.maxSnapshotBytes else contract.board.maxVideoBytes

    fun validatePost(draft: PostDraft, contract: UsaContract): PostValidation {
        val errors = ArrayList<String>()
        val kind = draft.kind
        val text = draft.text.trim()
        if (kind == null) {
            errors.add("Choose a note, a snapshot, or a video.")
            return PostValidation(false, errors)
        }
        val maxText = contract.board.maxTextLength
        if (kind == PostKind.NOTE) {
            if (text.isEmpty()) errors.add("Write a short note.")
            if (text.length > maxText) errors.add("Notes can be at most $maxText characters.")
        } else {
            if (text.length > maxText) errors.add("Text can be at most $maxText characters.")
            val type = draft.mediaType
            if (type.isNullOrEmpty()) {
                errors.add(if (kind == PostKind.SNAPSHOT) "Choose a snapshot to post." else "Choose a video to post.")
            } else {
                val allowed = if (kind == PostKind.SNAPSHOT) contract.board.allowedImageTypes else contract.board.allowedVideoTypes
                if (type.lowercase() !in allowed) {
                    errors.add(
                        if (kind == PostKind.SNAPSHOT) "Use a JPEG, PNG, or WebP image." else "Use an MP4, WebM, or QuickTime video.",
                    )
                }
                val limit = mediaLimitFor(kind, contract)
                if (draft.mediaSize <= 0L) {
                    errors.add("The file is empty.")
                } else if (draft.mediaSize > limit) {
                    val mb = Math.round(limit / 1048576.0)
                    errors.add(
                        if (kind == PostKind.SNAPSHOT) "Snapshots can be at most $mb MB." else "Videos can be at most $mb MB.",
                    )
                }
            }
        }
        return PostValidation(errors.isEmpty(), errors)
    }

    fun canAddPost(count: Int, contract: UsaContract): Boolean = count < contract.board.maxPostsPerBoard

    fun pickNewerPost(a: BoardPost, b: BoardPost): BoardPost {
        if (a.createdAt < b.createdAt) return b
        if (b.createdAt < a.createdAt) return a
        return if (a.id < b.id) b else a
    }

    fun sortPostsNewestFirst(posts: List<BoardPost>): List<BoardPost> =
        posts.sortedWith(compareByDescending<BoardPost> { it.createdAt }.thenByDescending { it.id })

    /** Adds one post and caps the board at the contract limit. */
    fun appendPost(posts: List<BoardPost>, post: BoardPost, contract: UsaContract): List<BoardPost> =
        sortPostsNewestFirst(posts + post).take(contract.board.maxPostsPerBoard)

    /**
     * Commutative, idempotent merge of two post lists: the same post id keeps
     * the newer timestamp (higher id on a tie), and each board is capped at
     * [BoardConfig.maxPostsPerBoard]. This is the Freenet relay state merge.
     */
    fun mergePosts(local: List<BoardPost>, remote: List<BoardPost>, contract: UsaContract): List<BoardPost> {
        val byId = LinkedHashMap<String, BoardPost>()
        for (post in local + remote) {
            if (post.id.isEmpty()) continue
            val existing = byId[post.id]
            byId[post.id] = if (existing != null) pickNewerPost(existing, post) else post
        }
        val counts = HashMap<String, Int>()
        val out = ArrayList<BoardPost>()
        for (post in sortPostsNewestFirst(byId.values.toList())) {
            val count = counts[post.boardId] ?: 0
            if (count >= contract.board.maxPostsPerBoard) continue
            counts[post.boardId] = count + 1
            out.add(post)
        }
        return out
    }

    fun postsForBoard(posts: List<BoardPost>, boardId: String): List<BoardPost> =
        sortPostsNewestFirst(posts.filter { it.boardId == boardId })

    fun isZkEnvelope(envelope: ZkEnvelope?, contract: UsaContract): Boolean {
        if (envelope == null) return false
        return envelope.v == contract.zk.envelopeVersion &&
            envelope.kdf == contract.zk.kdf &&
            envelope.iterations >= 10000 &&
            envelope.salt.isNotEmpty() &&
            envelope.iv.isNotEmpty() &&
            envelope.ciphertext.isNotEmpty()
    }

    fun isSealedPost(post: BoardPost): Boolean = post.visibility == PostVisibility.ZK || post.envelope != null

    /** A sealed post is readable only with the passphrase key. */
    fun canReadPost(post: BoardPost, hasKey: Boolean): Boolean = !isSealedPost(post) || hasKey

    /** Board pins closer than this many pixels cluster at low zoom. */
    const val BOARD_PIN_CLUSTER_RADIUS = 56

    /** Pins stop clustering at this zoom and show one message-board pin each. */
    const val BOARD_PIN_CLUSTER_MAX_ZOOM = 13

    /** Highest number shown in the recent-message badge before it becomes 99+. */
    const val RECENT_MESSAGE_BADGE_CAP = 99

    /**
     * Text for the recent-message badge on a board pin. The board keeps the newest
     * posts (at most 200), so its post count is the number of recent messages.
     */
    fun recentMessageBadge(count: Int, cap: Int = RECENT_MESSAGE_BADGE_CAP): String =
        if (count > cap) "$cap+" else Math.max(0, count).toString()

    private const val ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz"

    fun makePostId(seed: Long): String {
        val out = StringBuilder(16)
        var state = ((Math.abs(seed) + 0x9e3779b9L) and 0xffffffffL).toInt()
        for (i in 0 until 16) {
            val mixed = (state xor (state ushr 15)).toLong() and 0xffffffffL
            state = ((mixed * 2246822519L + i.toLong()) and 0xffffffffL).toInt()
            val index = ((state.toLong() and 0xffffffffL) % ID_ALPHABET.length.toLong()).toInt()
            out.append(ID_ALPHABET[index])
        }
        return out.toString()
    }

    // Personal mailboxes (P-070)
    fun formatMicros(micros: Long, currency: String = "USD"): String {
        val value = if (micros < 0) 0L else micros
        val decimal = java.math.BigDecimal.valueOf(value)
            .divide(java.math.BigDecimal.valueOf(1_000_000L), 4, java.math.RoundingMode.DOWN)
            .stripTrailingZeros()
            .toPlainString()
        return if (currency == "USD") "$" + decimal else "$decimal $currency"
    }

    fun mailboxPriceText(cfg: UsaContract): String =
        "${formatMicros(cfg.mailbox.priceMicros, cfg.mailbox.currency)} / ${cfg.mailbox.periodDays} days"

    fun mailboxActive(expiresAt: Long, now: Long = System.currentTimeMillis()): Boolean = expiresAt > now

    fun renewedExpiry(expiresAt: Long, now: Long, periodDays: Int = 30): Long =
        Math.max(expiresAt, now) + periodDays.toLong() * 86_400_000L

    fun validMailboxName(name: String?, cfg: UsaContract): String? {
        if (name == null) return null
        val clean = name.replace(Regex("[\\p{Cntrl}]"), " ").replace(Regex("\\s+"), " ").trim()
        return if (clean.isEmpty() || clean.length > cfg.mailbox.maxNameLength) null else clean
    }

    fun validateMailboxText(text: String?, cfg: UsaContract): Pair<Boolean, String> {
        val clean = (text ?: "").trim()
        return Pair(clean.length <= cfg.mailbox.maxTextLength, clean)
    }

    fun isValidOwnerKey(key: String?): Boolean {
        if (key == null) return false
        return try {
            val bytes = java.util.Base64.getDecoder().decode(key)
            bytes.size == 65 && bytes[0] == 4.toByte()
        } catch (_: Exception) {
            false
        }
    }

    fun mailboxBoardCenter(boardId: String, cellDegrees: Double): LatLng? {
        val cell = parseBoardId(boardId) ?: return null
        return boardCenterAtCell(cell.first, cell.second, cellDegrees)
    }

}
