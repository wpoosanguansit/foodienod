package com.foodienod.usamap.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import arrow.core.Either
import com.foodienod.usamap.core.BoardPost
import com.foodienod.usamap.core.DrillLevel
import com.foodienod.usamap.core.DrillState
import com.foodienod.usamap.core.FreenetTransport
import com.foodienod.usamap.core.LatLng
import com.foodienod.usamap.core.Mailbox
import com.foodienod.usamap.core.MailboxIdentity
import com.foodienod.usamap.core.MailboxMessage
import com.foodienod.usamap.core.MailboxTransport
import com.foodienod.usamap.core.MailboxWallet
import com.foodienod.usamap.core.MediaAttachment
import com.foodienod.usamap.core.MediaRef
import com.foodienod.usamap.core.Place
import com.foodienod.usamap.core.PlaceSearchResult
import com.foodienod.usamap.core.PostDraft
import com.foodienod.usamap.core.SampleBoard
import com.foodienod.usamap.core.PostKind
import com.foodienod.usamap.core.PostVisibility
import com.foodienod.usamap.core.UsaContract
import com.foodienod.usamap.core.UsaData
import com.foodienod.usamap.core.UsaError
import com.foodienod.usamap.core.UsaRules
import com.foodienod.usamap.core.UsaZk
import java.util.Locale
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

data class OpenedPost(
    val text: String,
    val mediaBytes: ByteArray? = null,
    val mediaMime: String = "",
    val kind: PostKind = PostKind.NOTE,
)

data class CameraCommand(val id: Int, val lng: Double, val lat: Double, val zoom: Double)

data class OpenedMailboxMessage(
    val text: String,
    val kind: String = "note",
    val mediaBytes: ByteArray? = null,
    val mediaMime: String = "",
)

/** Small key/value store for the device mailbox key and wallet id. */
interface MailboxKeyStore {
    fun get(key: String): String?
    fun put(key: String, value: String)
}

class MemoryMailboxKeyStore : MailboxKeyStore {
    private val values = HashMap<String, String>()
    override fun get(key: String): String? = values[key]
    override fun put(key: String, value: String) {
        values[key] = value
    }
}

/**
 * UI state and actions for the USA map: drill-down, current-location board,
 * search, and the public/zero-knowledge composer. Blocking network and crypto
 * work runs on Dispatchers.IO; failures resolve to [Either] and become status text.
 */
class UsaMapState(
    val data: UsaData,
    val transport: FreenetTransport,
    private val scope: CoroutineScope,
    private val keyStore: MailboxKeyStore = MemoryMailboxKeyStore(),
) {
    val contract: UsaContract get() = data.contract

    var drill by mutableStateOf(DrillState())
        private set
    var userLocation by mutableStateOf<LatLng?>(null)
        private set
    var boardId by mutableStateOf("")
        private set
    var boardCenter by mutableStateOf<LatLng?>(null)
        private set
    var posts by mutableStateOf<List<BoardPost>>(emptyList())
        private set
    var notice by mutableStateOf("Showing the USA. Allow location to post to the board where you are.")
    /** Counter bumped when a board should pop open in the panel. */
    var panelRequest by mutableStateOf(0)
        private set
    /** One-line message for the quick Leave a message box. */
    var quickText by mutableStateOf("")
    var query by mutableStateOf("")
    var results by mutableStateOf<List<PlaceSearchResult>>(emptyList())
        private set
    var chosen by mutableStateOf<PlaceSearchResult?>(null)
        private set
    var status by mutableStateOf("")
    var draftKind by mutableStateOf(PostKind.NOTE)
    var draftText by mutableStateOf("")
    var draftVisibility by mutableStateOf(PostVisibility.PUBLIC)
    var draftPassphrase by mutableStateOf("")
    var draftMedia by mutableStateOf<MediaAttachment?>(null)
    var openPassphrase by mutableStateOf("")
    var opened by mutableStateOf<Map<String, OpenedPost>>(emptyMap())
        private set
    var viewedBoard by mutableStateOf<SampleBoard?>(null)
        private set
    var viewedPosts by mutableStateOf<List<BoardPost>>(emptyList())
        private set
    var cameraCommand by mutableStateOf<CameraCommand?>(null)
        private set
    var openingPostId by mutableStateOf("")
        private set
    var posting by mutableStateOf(false)
        private set
    // Personal mailboxes (P-070)
    var panelTab by mutableStateOf("board")
        private set
    var mailboxes by mutableStateOf<List<Mailbox>>(emptyList())
        private set
    var openedMailbox by mutableStateOf<Mailbox?>(null)
        private set
    var mailboxMessages by mutableStateOf<List<MailboxMessage>>(emptyList())
        private set
    var openedMailboxMessages by mutableStateOf<Map<String, OpenedMailboxMessage>>(emptyMap())
        private set
    var mailboxWallet by mutableStateOf<MailboxWallet?>(null)
        private set
    var mailboxStatus by mutableStateOf("")
    var mailboxName by mutableStateOf("")
    var mailboxText by mutableStateOf("")
    var mailboxMedia by mutableStateOf<MediaAttachment?>(null)
        private set
    var mailboxPosting by mutableStateOf(false)
        private set
    private var cameraCounter = 0

    val canPost: Boolean
        get() {
            val user = userLocation ?: return false
            val center = boardCenter ?: return false
            return UsaRules.canPostToBoard(user, center, contract.board.radiusMeters)
        }

    val boardRule: String
        get() {
            val user = userLocation ?: return "Allow location to post to the board where you are."
            val center = boardCenter ?: return "Allow location to post to the board where you are."
            val meters = Math.round(UsaRules.haversineMeters(user, center))
            return if (UsaRules.canPostToBoard(user, center, contract.board.radiusMeters)) {
                "You are $meters m from this board’s center. You can post here."
            } else {
                "You are $meters m from this board’s center. Posts are allowed within ${contract.board.radiusMeters.toInt()} m."
            }
        }

    val mailboxTransport: MailboxTransport? get() = transport as? MailboxTransport

    /** The board tile whose mailboxes the Mailboxes tab shows. */
    val mailboxTargetBoard: String get() = viewedSample?.boardId ?: boardId

    /** True when the user can leave a mailbox message on the viewed tile. */
    val mailboxInRange: Boolean
        get() {
            val user = userLocation ?: return false
            val center = UsaRules.mailboxBoardCenter(mailboxTargetBoard, contract.board.cellDegrees) ?: return false
            return UsaRules.canPostToBoard(user, center, contract.board.radiusMeters)
        }

    /** Public key of this device's mailbox identity, or null before the first key. */
    val mailboxOwnerKey: String?
        get() = readIdentity()?.publicKey

    /** True when the open mailbox belongs to this device's key. */
    val mailboxOwned: Boolean
        get() {
            val identity = readIdentity() ?: return false
            return openedMailbox?.ownerKey == identity.publicKey
        }

    /** The sample board in the floating panel; null when you are on that board yourself. */
    val viewedSample: SampleBoard?
        get() = viewedBoard?.takeIf { it.boardId != boardId }

    /** Steps for adding a simple post to the sample board in the panel. */
    val sampleGuide: String
        get() {
            val board = viewedSample ?: return ""
            val center = board.center
            val radius = contract.board.radiusMeters.toInt()
            val here = userLocation?.let { user ->
                val meters = Math.round(UsaRules.haversineMeters(user, center))
                if (UsaRules.canPostToBoard(user, center, contract.board.radiusMeters)) {
                    "You are $meters m from the center now, so you can post here."
                } else {
                    "You are $meters m from the center now. Move inside the cell to post."
                }
            } ?: "Your location is not known yet."
            return "1. Your location must be inside this board’s cell: within $radius m of ${center.lat}, ${center.lng}. $here\n" +
                "2. Move your test location. Android emulator: adb emu geo fix ${center.lng} ${center.lat}. iOS Simulator: xcrun simctl location booted set ${center.lat},${center.lng}. In a browser: DevTools → Sensors → Location → Other.\n" +
                "3. Tap “Use my location”. This board becomes your location board.\n" +
                "4. Type a short message in the Leave a message box and tap “Send” (up to ${contract.board.maxTextLength} characters). Tap “More options” for a snapshot, video, or sealed post."
        }

    val breadcrumb: String
        get() = listOfNotNull(
            "USA",
            drill.stateName.takeIf { it.isNotEmpty() },
            drill.city.takeIf { it.isNotEmpty() },
            drill.address.takeIf { it.isNotEmpty() },
        ).joinToString(" › ")

    fun moveCamera(lng: Double, lat: Double, zoom: Double) {
        cameraCounter += 1
        cameraCommand = CameraCommand(cameraCounter, lng, lat, UsaRules.clampZoom(zoom, contract))
    }

    /** Back to the USA overview. */
    fun showCountry() {
        drill = DrillState()
        chosen = null
        results = emptyList()
        val view = UsaRules.initialView(null, contract)
        moveCamera(view.centerLng, view.centerLat, view.zoom)
        notice = "Showing the USA."
    }

    fun locateFailure(message: String) {
        notice = message
    }

    /** Default action: show the user's current location and its board. */
    fun setLocation(lng: Double, lat: Double, message: String = "Showing your current location.") {
        val location = LatLng(lng, lat)
        if (!UsaRules.isValidLocation(location)) {
            notice = "Location is not valid. Showing the USA."
            return
        }
        userLocation = location
        notice = message
        val state = UsaRules.stateAt(lng, lat, data.states)
        val city = if (state != null) UsaRules.nearestCity(lng, lat, state.code, 2.0, data.cities) else null
        drill = if (state != null) {
            DrillState(DrillLevel.CITY, state.code, state.name, city?.name ?: "", "")
        } else {
            DrillState()
        }
        chosen = null
        moveCamera(lng, lat, contract.view.locationZoom)
        loadBoard(lng, lat)
    }

    private fun loadBoard(lng: Double, lat: Double) {
        val cell = contract.board.cellDegrees
        val id = UsaRules.boardIdFor(lng, lat, cell)
        boardId = id
        boardCenter = UsaRules.boardCenterFor(lng, lat, cell)
        posts = emptyList()
        opened = emptyMap()
        openedMailbox = null
        mailboxMessages = emptyList()
        openedMailboxMessages = emptyMap()
        mailboxes = emptyList()
        if (panelTab == "mailboxes") refreshMailboxes()
        scope.launch {
            val fetched = withContext(Dispatchers.IO) { transport.fetchBoard(id) }
            fetched.fold(
                { error -> status = "Board could not load: ${error.message}" },
                { state -> posts = UsaRules.postsForBoard(state.posts, id) },
            )
        }
    }

    /** Opens a sample board in the floating panel and moves the camera to its cell. */
    fun selectSampleBoard(id: String) {
        val board = UsaRules.sampleBoardById(id, data.sampleBoards) ?: return
        viewedBoard = board
        viewedPosts = emptyList()
        status = ""
        results = emptyList()
        val region = UsaRules.stateByCode(board.state, data.states)
        drill = DrillState(DrillLevel.ADDRESS, board.state, region?.name ?: "", board.city, board.address)
        notice = "Sample board: ${board.name}."
        panelRequest += 1
        openedMailbox = null
        mailboxMessages = emptyList()
        openedMailboxMessages = emptyMap()
        if (panelTab == "mailboxes") refreshMailboxes()
        moveCamera(board.center.lng, board.center.lat, contract.view.locationZoom)
        scope.launch {
            val fetched = withContext(Dispatchers.IO) { transport.fetchBoard(board.boardId) }
            val seeded = UsaRules.sampleBoardPosts(board)
            val posts = fetched.fold({ seeded }, { boardState -> UsaRules.mergePosts(seeded, boardState.posts, contract) })
            if (viewedBoard?.id == board.id) viewedPosts = UsaRules.postsForBoard(posts, board.boardId)
        }
    }

    /** Opens the user's location board in the panel (tapping its map pin). */
    fun openOwnBoard() {
        viewedBoard = null
        viewedPosts = emptyList()
        results = emptyList()
        status = ""
        notice = if (boardId.isNotEmpty()) "Your location board." else "Showing the USA."
        panelRequest += 1
        openedMailbox = null
        mailboxMessages = emptyList()
        openedMailboxMessages = emptyMap()
        if (panelTab == "mailboxes") refreshMailboxes()
    }

    /** Closes the sample board panel and returns to the location board. */
    fun closeSampleBoard() {
        viewedBoard = null
        viewedPosts = emptyList()
        notice = if (userLocation != null) "Showing your location board." else "Showing the USA."
        openedMailbox = null
        mailboxMessages = emptyList()
        openedMailboxMessages = emptyMap()
        if (panelTab == "mailboxes") refreshMailboxes()
    }

    fun runSearch() {
        results = UsaRules.searchLocal(query, data)
        status = if (results.isEmpty()) "No match. Try a restaurant, city, or neighborhood name." else ""
    }

    /** Drill to a search result or a place pin and show its address. */
    fun selectResult(result: PlaceSearchResult) {
        val state = UsaRules.stateByCode(result.stateCode, data.states)
        chosen = result
        results = emptyList()
        val isAddress = result.address != null
        drill = DrillState(
            level = if (isAddress) DrillLevel.ADDRESS else DrillLevel.CITY,
            stateCode = result.stateCode,
            stateName = state?.name ?: "",
            city = result.city,
            address = if (isAddress) result.label else "",
        )
        notice = "Showing this address: ${result.label}"
        moveCamera(result.lng, result.lat, if (isAddress) contract.view.addressZoom else contract.view.cityZoom)
    }

    fun selectPlace(place: Place) {
        selectResult(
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

    /** Map tap: nearest sample board, else nearest restaurant pin, else the state/city at that point. */
    fun onMapTap(lng: Double, lat: Double) {
        val sample = UsaRules.nearestSampleBoard(lng, lat, 60.0, data.sampleBoards)
        if (sample != null) {
            selectSampleBoard(sample.id)
            return
        }
        val place = UsaRules.nearestPlace(lng, lat, 300.0, data.places)
        if (place != null) {
            selectPlace(place)
            return
        }
        val state = UsaRules.stateAt(lng, lat, data.states)
        val city = if (state != null) UsaRules.nearestCity(lng, lat, state.code, 2.0, data.cities) else null
        val label = when {
            city != null -> "${city.name}, ${state!!.code}"
            state != null -> state.name
            else -> String.format(Locale.US, "Point %.4f, %.4f", lat, lng)
        }
        val result = PlaceSearchResult(
            label = label,
            lng = lng,
            lat = lat,
            kind = "place",
            placeId = null,
            stateCode = state?.code ?: "",
            city = city?.name ?: "",
            address = label,
        )
        chosen = result
        results = emptyList()
        drill = DrillState(DrillLevel.ADDRESS, state?.code ?: "", state?.name ?: "", city?.name ?: "", label)
        notice = "Showing this address: $label"
        moveCamera(lng, lat, contract.view.addressZoom)
    }

    fun onCameraIdle(zoom: Double) {
        val level = UsaRules.levelForZoom(zoom, contract)
        if (level == drill.level) return
        drill = when (level) {
            DrillLevel.COUNTRY -> DrillState()
            DrillLevel.STATE -> DrillState(DrillLevel.STATE, drill.stateCode, drill.stateName, "", "")
            DrillLevel.CITY -> drill.copy(level = DrillLevel.CITY, address = "")
            DrillLevel.ADDRESS -> drill.copy(level = DrillLevel.ADDRESS)
        }
    }

    fun attachMedia(bytes: ByteArray, mime: String) {
        if (bytes.isEmpty()) {
            status = "That file is empty."
            return
        }
        val kind = UsaRules.postKindForMime(mime, contract)
        if (kind == null) {
            status = "Use a JPEG, PNG, or WebP image, or an MP4, WebM, or QuickTime video."
            return
        }
        draftKind = kind
        draftMedia = MediaAttachment(bytes, mime, bytes.size.toLong())
        status = "Attached ${bytes.size / 1024} KB ${if (kind == PostKind.SNAPSHOT) "snapshot" else "video"}."
    }

    fun clearMedia() {
        draftMedia = null
        status = ""
    }

    /** Fast path: leave one public note with the quick Leave a message box. */
    fun quickPost() {
        if (posting) return
        val text = quickText.trim()
        if (text.isEmpty()) {
            status = "Write a short message first."
            return
        }
        draftKind = PostKind.NOTE
        draftVisibility = PostVisibility.PUBLIC
        draftMedia = null
        draftText = text
        publish(quick = true)
    }

    /** Post to the board of the user's current location (public or sealed). */
    fun publish(quick: Boolean = false) {
        if (posting) return
        val user = userLocation
        val center = boardCenter
        if (user == null || center == null || !UsaRules.canPostToBoard(user, center, contract.board.radiusMeters)) {
            status = "You can only post to the board at your current location (within ${contract.board.radiusMeters.toInt()} m of its center). Allow location and try again."
            return
        }
        if (boardId.isEmpty()) {
            status = "Allow location to post to the board where you are."
            return
        }
        if (!UsaRules.canAddPost(posts.size, contract)) {
            status = "This board is full. It holds ${contract.board.maxPostsPerBoard} posts."
            return
        }
        val kind = draftKind
        val text = draftText.trim()
        val media = draftMedia
        val draft = PostDraft(
            kind = kind,
            text = text,
            mediaType = if (kind == PostKind.NOTE) null else media?.mime,
            mediaSize = if (kind == PostKind.NOTE) 0L else media?.size ?: 0L,
        )
        val validation = UsaRules.validatePost(draft, contract)
        if (!validation.ok) {
            status = validation.errors.firstOrNull() ?: "The post is not valid."
            return
        }
        val visibility = draftVisibility
        val passphrase = draftPassphrase
        if (visibility == PostVisibility.ZK && passphrase.length < 8) {
            status = "Use a passphrase of at least 8 characters for a sealed post."
            return
        }
        val targetBoard = boardId
        val createdAt = System.currentTimeMillis()
        val postId = UsaRules.makePostId(createdAt + text.length)
        posting = true
        status = "Posting…"
        scope.launch {
            val outcome = withContext(Dispatchers.IO) {
                buildPost(kind, text, if (kind == PostKind.NOTE) null else media, visibility, passphrase, targetBoard, postId, createdAt)
            }
            outcome.fold(
                { error ->
                    status = error.message
                    posting = false
                },
                { post ->
                    val published = withContext(Dispatchers.IO) { transport.publishPost(post) }
                    posting = false
                    published.fold(
                        { error -> status = error.message },
                        { state ->
                            posts = UsaRules.postsForBoard(state.posts, targetBoard)
                            draftText = ""
                            if (quick) quickText = ""
                            draftMedia = null
                            draftPassphrase = ""
                            status = if (quick) "Message added to your board." else "Post added to your board."
                        },
                    )
                },
            )
        }
    }

    private fun buildPost(
        kind: PostKind,
        text: String,
        media: MediaAttachment?,
        visibility: PostVisibility,
        passphrase: String,
        targetBoard: String,
        postId: String,
        createdAt: Long,
    ): Either<UsaError, BoardPost> {
        if (visibility == PostVisibility.ZK) {
            val prepared = when (val key = UsaZk.prepareKey(passphrase, contract)) {
                is Either.Left -> return key
                is Either.Right -> key.value
            }
            val payload = JSONObject().put("kind", kind.wire).put("text", text)
            if (kind != PostKind.NOTE && media != null) {
                val mediaId = "m" + UsaRules.makePostId(createdAt + media.size)
                val encrypted = when (val enc = UsaZk.encryptBytes(prepared.key, media.bytes, contract.zk.ivBytes)) {
                    is Either.Left -> return enc
                    is Either.Right -> enc.value
                }
                when (val upload = transport.uploadMedia(encrypted.bytes, mediaId, media.mime, true, media.size)) {
                    is Either.Left -> return upload
                    is Either.Right -> Unit
                }
                payload.put(
                    "media",
                    JSONObject()
                        .put("id", mediaId)
                        .put("mime", media.mime)
                        .put("size", media.size)
                        .put("encrypted", true)
                        .put("iv", encrypted.iv),
                )
            }
            val envelope = when (val sealed = UsaZk.sealPayloadWithKey(prepared, payload.toString(), contract)) {
                is Either.Left -> return sealed
                is Either.Right -> sealed.value
            }
            return Either.Right(
                BoardPost(postId, targetBoard, createdAt, "Neighbor", PostVisibility.ZK, envelope = envelope),
            )
        }
        var mediaRef: MediaRef? = null
        if (kind != PostKind.NOTE && media != null) {
            val mediaId = "m" + UsaRules.makePostId(createdAt + media.size)
            when (val upload = transport.uploadMedia(media.bytes, mediaId, media.mime, false, media.size)) {
                is Either.Left -> return upload
                is Either.Right -> mediaRef = upload.value
            }
        }
        return Either.Right(
            BoardPost(
                id = postId,
                boardId = targetBoard,
                createdAt = createdAt,
                author = "Neighbor",
                visibility = PostVisibility.PUBLIC,
                kind = kind,
                text = text,
                media = mediaRef,
            ),
        )
    }

    /** Open a sealed post with the typed passphrase and decrypt its media, if any. */
    fun openPost(post: BoardPost) {
        val envelope = post.envelope ?: return
        if (openPassphrase.length < 8) {
            status = "Enter the passphrase (8 or more characters) to open this sealed post."
            return
        }
        val passphrase = openPassphrase
        openingPostId = post.id
        status = ""
        scope.launch {
            val result = withContext(Dispatchers.IO) { openOnIo(passphrase, envelope) }
            openingPostId = ""
            result.fold(
                { error -> status = error.message },
                { value -> opened = opened + (post.id to value) },
            )
        }
    }

    private fun openOnIo(passphrase: String, envelope: com.foodienod.usamap.core.ZkEnvelope): Either<UsaError, OpenedPost> {
        val openedPayload = when (val result = UsaZk.openPayload(passphrase, envelope, contract)) {
            is Either.Left -> return result
            is Either.Right -> result.value
        }
        return try {
            val obj = JSONObject(openedPayload.payloadJson)
            val kind = PostKind.fromWire(obj.optString("kind", "note")) ?: PostKind.NOTE
            val text = obj.optString("text", "")
            val mediaObj = obj.optJSONObject("media")
            var mediaBytes: ByteArray? = null
            var mime = ""
            if (mediaObj != null) {
                val mediaId = mediaObj.optString("id", "")
                mime = mediaObj.optString("mime", "")
                val fetched = when (val result = transport.fetchMedia(mediaId)) {
                    is Either.Left -> return result
                    is Either.Right -> result.value
                }
                val iv = mediaObj.optString("iv", "")
                mediaBytes = if (iv.isNotEmpty()) {
                    when (val decrypted = UsaZk.decryptBytes(openedPayload.key, iv, fetched)) {
                        is Either.Left -> return decrypted
                        is Either.Right -> decrypted.value
                    }
                } else {
                    fetched
                }
            }
            Either.Right(OpenedPost(text, mediaBytes, mime, kind))
        } catch (error: Exception) {
            Either.Left(UsaError("This sealed post is damaged."))
        }
    }

    // ---- Personal mailboxes (P-070) ------------------------------------------

    private fun readIdentity(): MailboxIdentity? {
        val raw = keyStore.get("identity") ?: return null
        return try {
            val obj = JSONObject(raw)
            MailboxIdentity(
                privateKeyBase64 = obj.getString("privateKeyBase64"),
                publicKey = obj.getString("publicKey"),
                renewToken = obj.getString("renewToken"),
            )
        } catch (_: Exception) {
            null
        }
    }

    /** Key file JSON (public key, private key, renewal secret) for password-manager saving. */
    fun mailboxKeyExportJson(): String? {
        val id = readIdentity() ?: return null
        return JSONObject()
            .put("version", 1)
            .put("kind", "foodienod-mailbox-key")
            .put("publicKey", id.publicKey)
            .put("privateKeyBase64", id.privateKeyBase64)
            .put("renewToken", id.renewToken)
            .toString()
    }

    /** Set the mailboxes tab status line from the platform layer. */
    fun setMailboxStatusMessage(message: String) {
        mailboxStatus = message
    }

    private fun ensureIdentity(): MailboxIdentity? {
        readIdentity()?.let { return it }
        return when (val created = UsaZk.generateMailboxIdentity()) {
            is Either.Left -> {
                mailboxStatus = created.value.message
                null
            }
            is Either.Right -> {
                val id = created.value
                keyStore.put(
                    "identity",
                    JSONObject()
                        .put("privateKeyBase64", id.privateKeyBase64)
                        .put("publicKey", id.publicKey)
                        .put("renewToken", id.renewToken)
                        .toString(),
                )
                id
            }
        }
    }

    private fun mailboxDate(timestamp: Long): String =
        java.text.SimpleDateFormat("yyyy-MM-dd", Locale.US).format(java.util.Date(timestamp)) + " UTC"

    /** Switch the panel tab: Board or Mailboxes. */
    fun selectPanelTab(tab: String) {
        panelTab = if (tab == "mailboxes") "mailboxes" else "board"
        mailboxStatus = ""
        if (panelTab == "board") {
            openedMailbox = null
            mailboxMessages = emptyList()
            openedMailboxMessages = emptyMap()
        } else {
            refreshMailboxes()
        }
    }

    fun refreshMailboxes() {
        scope.launch { loadMailboxTab(openedMailbox?.id) }
    }

    fun openMailbox(id: String) {
        panelTab = "mailboxes"
        mailboxStatus = ""
        openedMailboxMessages = emptyMap()
        scope.launch { loadMailboxTab(id) }
    }

    fun closeMailbox() {
        openedMailbox = null
        mailboxMessages = emptyList()
        openedMailboxMessages = emptyMap()
        mailboxStatus = ""
        refreshMailboxes()
    }

    private suspend fun loadMailboxTab(openedId: String?) {
        val mt = mailboxTransport ?: return
        val target = mailboxTargetBoard
        if (target.isEmpty()) {
            mailboxes = emptyList()
            openedMailbox = null
            mailboxMessages = emptyList()
            openedMailboxMessages = emptyMap()
            return
        }
        val result = withContext(Dispatchers.IO) {
            val wallet = mt.fetchWallet(keyStore.get("wallet") ?: "").fold({ null }, { it })
            if (wallet != null && wallet.walletId.isNotEmpty()) keyStore.put("wallet", wallet.walletId)
            val list = mt.fetchMailboxes(target).fold({ emptyList() }, { it })
            val view = if (openedId != null) list.firstOrNull { it.id == openedId } else null
            val messages = if (view != null) mt.fetchMailboxMessages(view.id).fold({ emptyList() }, { it }) else emptyList()
            val identity = readIdentity()
            val opened = if (view != null && identity != null && identity.publicKey == view.ownerKey) {
                val map = HashMap<String, OpenedMailboxMessage>()
                for (message in messages) {
                    decryptMailboxMessageBlocking(identity, message)?.let { map[message.id] = it }
                }
                map
            } else {
                emptyMap()
            }
            Pair(wallet, Pair(list, Pair(view, Pair(messages, opened))))
        }
        val wallet = result.first
        val (list, rest) = result.second
        val (view, tail) = rest
        val (messages, opened) = tail
        if (wallet != null) mailboxWallet = wallet
        mailboxes = list
        openedMailbox = view
        mailboxMessages = messages
        openedMailboxMessages = opened
    }

    private fun decryptMailboxMessageBlocking(identity: MailboxIdentity, message: MailboxMessage): OpenedMailboxMessage? {
        val opened = when (val result = UsaZk.openMailboxEnvelope(identity, message.envelope, contract)) {
            is Either.Left -> return null
            is Either.Right -> result.value
        }
        return try {
            val obj = JSONObject(opened.payloadJson)
            val text = obj.optString("text", "")
            val mediaObj = obj.optJSONObject("media")
            var bytes: ByteArray? = null
            var mime = ""
            if (mediaObj != null) {
                mime = mediaObj.optString("mime", "")
                val mediaId = mediaObj.optString("id", "")
                val fetched = transport.fetchMedia(mediaId).fold({ null }, { it })
                if (fetched != null) {
                    val iv = mediaObj.optString("iv", "")
                    bytes = if (iv.isNotEmpty()) {
                        UsaZk.decryptBytes(opened.key, iv, fetched).fold({ null }, { it })
                    } else {
                        fetched
                    }
                }
            }
            OpenedMailboxMessage(text = text, kind = obj.optString("kind", "note"), mediaBytes = bytes, mediaMime = mime)
        } catch (_: Exception) {
            null
        }
    }

    /** Create a paid personal mailbox on the viewed tile. */
    fun createMailbox() {
        if (mailboxPosting) return
        val mt = mailboxTransport ?: run { mailboxStatus = "This build has no mailbox relay."; return }
        val target = mailboxTargetBoard
        if (target.isEmpty()) {
            mailboxStatus = "Allow location first to find this tile."
            return
        }
        val name = UsaRules.validMailboxName(mailboxName, contract)
        if (name == null) {
            mailboxStatus = "Enter a mailbox name of 1 to ${contract.mailbox.maxNameLength} characters."
            return
        }
        val identity = ensureIdentity() ?: return
        mailboxPosting = true
        mailboxStatus = "Paying and creating your mailbox…"
        scope.launch {
            val outcome = withContext(Dispatchers.IO) {
                val wallet = mt.fetchWallet(keyStore.get("wallet") ?: "").fold({ null }, { it })
                    ?: return@withContext "The wallet could not load."
                keyStore.put("wallet", wallet.walletId)
                val action = mt.createMailbox(target, name, identity.publicKey, identity.renewToken, wallet.walletId)
                action.fold(
                    { it.message },
                    { result ->
                        if (result.wallet != null) mailboxWallet = result.wallet
                        if (result.ok) {
                            mailboxName = ""
                            "Mailbox “${result.mailbox?.name ?: name}” created. Active until ${mailboxDate(result.mailbox?.expiresAt ?: 0L)}."
                        } else {
                            result.error.ifEmpty { "Could not create the mailbox." }
                        }
                    },
                )
            }
            mailboxStatus = outcome
            mailboxPosting = false
            loadMailboxTab(openedMailbox?.id)
        }
    }

    /** Renew the user's own mailbox with another micro-payment. */
    fun renewMailbox(mailboxId: String) {
        if (mailboxPosting) return
        val mt = mailboxTransport ?: return
        val identity = ensureIdentity() ?: return
        mailboxPosting = true
        mailboxStatus = "Paying and renewing the mailbox…"
        scope.launch {
            val outcome = withContext(Dispatchers.IO) {
                val wallet = mt.fetchWallet(keyStore.get("wallet") ?: "").fold({ null }, { it })
                    ?: return@withContext "The wallet could not load."
                keyStore.put("wallet", wallet.walletId)
                val action = mt.renewMailbox(mailboxId, identity.renewToken, wallet.walletId)
                action.fold(
                    { it.message },
                    { result ->
                        if (result.wallet != null) mailboxWallet = result.wallet
                        if (result.ok) {
                            "Mailbox renewed. Active until ${mailboxDate(result.mailbox?.expiresAt ?: 0L)}."
                        } else {
                            result.error.ifEmpty { "Could not renew the mailbox." }
                        }
                    },
                )
            }
            mailboxStatus = outcome
            mailboxPosting = false
            loadMailboxTab(openedMailbox?.id)
        }
    }

    /**
     * Start a wallet top-up with the payment provider. onCheckout receives the
     * hosted checkout URL when the provider needs a browser; demo mode credits
     * the wallet at once and does not call it.
     */
    fun topUpWallet(amountMicros: Long, onCheckout: (String) -> Unit = {}) {
        if (mailboxPosting) return
        val mt = mailboxTransport ?: run { mailboxStatus = "This build has no mailbox relay."; return }
        mailboxPosting = true
        mailboxStatus = "Starting the payment…"
        scope.launch {
            val result = withContext(Dispatchers.IO) {
                val wallet = mt.fetchWallet(keyStore.get("wallet") ?: "").fold({ null }, { it })
                    ?: return@withContext Pair("The wallet could not load.", "")
                keyStore.put("wallet", wallet.walletId)
                mt.topUpWallet(wallet.walletId, amountMicros).fold(
                    { Pair(it.message, "") },
                    { topUp ->
                        if (topUp.wallet != null) mailboxWallet = topUp.wallet
                        val text = when {
                            topUp.redirectUrl.isNotEmpty() ->
                                "Finish the payment in your browser, then reopen Mailboxes to refresh your balance."
                            topUp.paid -> "Funds added to your wallet."
                            else -> "Payment is still pending. Refresh in a moment."
                        }
                        Pair(text, topUp.redirectUrl)
                    },
                )
            }
            mailboxStatus = result.first
            mailboxPosting = false
            if (result.second.isNotBlank()) onCheckout(result.second)
        }
    }

    fun clearMailboxMedia() {
        mailboxMedia = null
    }

    /** Attach an image or video to the next encrypted mailbox message. */
    fun attachMailboxMedia(bytes: ByteArray, mime: String) {
        val isImage = contract.board.allowedImageTypes.contains(mime) && bytes.size <= contract.board.maxSnapshotBytes
        val isVideo = contract.board.allowedVideoTypes.contains(mime) && bytes.size <= contract.board.maxVideoBytes
        if (!isImage && !isVideo) {
            mailboxStatus = "Choose a JPEG, PNG, WebP image (up to 5 MB) or an MP4, WebM, QuickTime video (up to 25 MB)."
            return
        }
        mailboxMedia = MediaAttachment(bytes, mime, bytes.size.toLong())
        mailboxStatus = ""
    }

    /** Encrypt the mailbox message (and optional media) for the owner and send it. */
    fun sendMailboxMessage() {
        if (mailboxPosting) return
        val mt = mailboxTransport ?: return
        val mailbox = openedMailbox ?: return
        val user = userLocation
        val center = UsaRules.mailboxBoardCenter(mailbox.boardId, contract.board.cellDegrees)
        if (user == null || center == null || !UsaRules.canPostToBoard(user, center, contract.board.radiusMeters)) {
            mailboxStatus = "You must be within ${contract.board.radiusMeters.toInt()} m of this tile’s center to leave a message."
            return
        }
        val check = UsaRules.validateMailboxText(mailboxText, contract)
        if (!check.first) {
            mailboxStatus = "A mailbox message can hold up to ${contract.mailbox.maxTextLength} characters."
            return
        }
        val text = check.second
        val media = mailboxMedia
        if (text.isEmpty() && media == null) {
            mailboxStatus = "Write a message or choose an image or video."
            return
        }
        mailboxPosting = true
        mailboxStatus = "Encrypting your message…"
        scope.launch {
            val outcome = withContext(Dispatchers.IO) {
                try {
                    val prepared = when (val result = UsaZk.prepareMailboxSeal(mailbox.ownerKey, contract)) {
                        is Either.Left -> return@withContext result.value.message
                        is Either.Right -> result.value
                    }
                    val payload = JSONObject().put("text", text)
                    if (media == null) {
                        payload.put("kind", "note")
                    } else {
                        payload.put("kind", if (media.mime.startsWith("video/")) "video" else "snapshot")
                        val mediaId = "m" + UsaRules.makePostId(System.currentTimeMillis() + media.size)
                        val encrypted = when (val enc = UsaZk.encryptBytes(prepared.key, media.bytes, contract.zk.ivBytes)) {
                            is Either.Left -> return@withContext enc.value.message
                            is Either.Right -> enc.value
                        }
                        val upload = when (val up = transport.uploadMedia(encrypted.bytes, mediaId, media.mime, true, media.size)) {
                            is Either.Left -> return@withContext up.value.message
                            is Either.Right -> up.value
                        }
                        payload.put(
                            "media",
                            JSONObject()
                                .put("id", upload.id)
                                .put("mime", media.mime)
                                .put("size", media.size)
                                .put("iv", encrypted.iv),
                        )
                    }
                    val envelope = when (val sealed = UsaZk.sealMailboxPayload(prepared, payload.toString(), contract)) {
                        is Either.Left -> return@withContext sealed.value.message
                        is Either.Right -> sealed.value
                    }
                    when (val sent = mt.sendMailboxMessage(mailbox.id, envelope, user.lng, user.lat)) {
                        is Either.Left -> sent.value.message
                        is Either.Right -> ""
                    }
                } catch (_: Exception) {
                    "Could not encrypt the message."
                }
            }
            if (outcome.isEmpty()) {
                mailboxText = ""
                mailboxMedia = null
                mailboxStatus = "Encrypted message sent. Only the owner can open it."
            } else {
                mailboxStatus = outcome
            }
            mailboxPosting = false
            loadMailboxTab(mailbox.id)
        }
    }

}
