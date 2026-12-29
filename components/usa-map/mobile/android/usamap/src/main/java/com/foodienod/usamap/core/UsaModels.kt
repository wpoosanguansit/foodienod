package com.foodienod.usamap.core

/** Error returned through Arrow [arrow.core.Either] by the USA map core. */
data class UsaError(val message: String)

enum class PostVisibility(val wire: String) {
    PUBLIC("public"),
    ZK("zk");

    companion object {
        fun fromWire(value: String?): PostVisibility? = entries.firstOrNull { it.wire == value }
    }
}

enum class PostKind(val wire: String) {
    NOTE("note"),
    SNAPSHOT("snapshot"),
    VIDEO("video");

    companion object {
        fun fromWire(value: String?): PostKind? = entries.firstOrNull { it.wire == value }
    }
}

enum class DrillLevel(val wire: String) {
    COUNTRY("country"),
    STATE("state"),
    CITY("city"),
    ADDRESS("address");

    companion object {
        fun fromWire(value: String?): DrillLevel? = entries.firstOrNull { it.wire == value }
    }
}

data class LatLng(val lng: Double, val lat: Double)

data class StateBounds(val west: Double, val east: Double, val south: Double, val north: Double)

data class StateRegion(
    val code: String,
    val name: String,
    val lng: Double,
    val lat: Double,
    val bounds: StateBounds,
)

data class City(val name: String, val state: String, val lng: Double, val lat: Double)

data class Place(
    val id: String,
    val name: String,
    val category: String,
    val address: String,
    val city: String,
    val state: String,
    val lng: Double,
    val lat: Double,
)

data class SampleBoardPost(
    val id: String,
    val createdAt: Long,
    val author: String,
    val text: String,
)

/** A sample board pinned on the map; people can read it and click through. */
data class SampleBoard(
    val id: String,
    val name: String,
    val placeId: String,
    val boardId: String,
    val center: LatLng,
    val city: String,
    val state: String,
    val address: String,
    val posts: List<SampleBoardPost>,
)

data class ProviderConfig(val styleUrl: String, val attribution: String, val geocoder: String)

data class ViewConfig(
    val fallbackCenterLng: Double,
    val fallbackCenterLat: Double,
    val fallbackZoom: Double,
    val locationZoom: Double,
    val minZoom: Double,
    val maxZoom: Double,
    val stateFitMaxZoom: Double,
    val cityZoom: Double,
    val addressZoom: Double,
)

data class DrillConfig(val levelMinZoom: Map<DrillLevel, Double>)

data class BoardConfig(
    val radiusMeters: Double,
    val cellDegrees: Double,
    val maxTextLength: Int,
    val maxSnapshotBytes: Long,
    val maxVideoBytes: Long,
    val allowedImageTypes: List<String>,
    val allowedVideoTypes: List<String>,
    val maxPostsPerBoard: Int,
    val publicBoardListLimit: Int,
)

data class VisibilityConfig(val modes: List<PostVisibility>, val default: PostVisibility)

data class ZkConfig(
    val kdf: String,
    val iterations: Int,
    val cipher: String,
    val saltBytes: Int,
    val ivBytes: Int,
    val keyBits: Int,
    val envelopeVersion: Int,
)

data class FreenetConfig(
    val contractKey: String,
    val gatewayUrl: String,
    val commandPath: String,
    val relayPath: String,
    val stateVersion: Int,
)

data class PlacesConfig(
    val categories: List<String>,
    val visibleMinZoom: Double,
    val addressSearchMinZoom: Double,
)

data class MailboxConfig(
    val priceMicros: Long,
    val currency: String,
    val periodDays: Int,
    val trialMicros: Long,
    val maxMailboxesPerBoard: Int,
    val maxMessagesPerMailbox: Int,
    val maxNameLength: Int,
    val maxTextLength: Int,
    val maxEnvelopeChars: Int,
    val keyAlg: String,
    val kdf: String,
    val cipher: String,
    val hkdfInfo: String,
    val envelopeVersion: Int,
)

data class UsaContract(
    val version: Int,
    val name: String,
    val provider: ProviderConfig,
    val view: ViewConfig,
    val drill: DrillConfig,
    val board: BoardConfig,
    val visibility: VisibilityConfig,
    val zk: ZkConfig,
    val freenet: FreenetConfig,
    val mailbox: MailboxConfig,
    val places: PlacesConfig,
)

data class UsaData(
    val contract: UsaContract,
    val states: List<StateRegion>,
    val cities: List<City>,
    val places: List<Place>,
    val sampleBoards: List<SampleBoard> = emptyList(),
)

data class DrillState(
    val level: DrillLevel = DrillLevel.COUNTRY,
    val stateCode: String = "",
    val stateName: String = "",
    val city: String = "",
    val address: String = "",
)

data class InitialView(
    val centerLng: Double,
    val centerLat: Double,
    val zoom: Double,
    val source: String,
)

data class PlaceSearchResult(
    val label: String,
    val lng: Double,
    val lat: Double,
    val kind: String,
    val placeId: String?,
    val stateCode: String,
    val city: String,
    val address: String?,
)

data class MediaRef(val id: String, val mime: String, val size: Long)

data class ZkEnvelope(
    val v: Int,
    val kdf: String,
    val iterations: Int,
    val salt: String,
    val iv: String,
    val ciphertext: String,
)

data class BoardPost(
    val id: String,
    val boardId: String,
    val createdAt: Long,
    val author: String,
    val visibility: PostVisibility,
    val kind: PostKind? = null,
    val text: String = "",
    val media: MediaRef? = null,
    val envelope: ZkEnvelope? = null,
)

data class BoardState(
    val version: Int,
    val boardId: String,
    val updatedAt: Long,
    val posts: List<BoardPost>,
    val transport: String = "local-mirror",
)

data class PostDraft(
    val kind: PostKind?,
    val text: String,
    val mediaType: String? = null,
    val mediaSize: Long = 0L,
)

data class PostValidation(val ok: Boolean, val errors: List<String>)

data class MediaAttachment(val bytes: ByteArray, val mime: String, val size: Long) {
    override fun equals(other: Any?): Boolean =
        other is MediaAttachment && mime == other.mime && size == other.size && bytes.contentEquals(other.bytes)

    override fun hashCode(): Int = 31 * (31 * bytes.contentHashCode() + mime.hashCode()) + size.hashCode()
}

data class Mailbox(
    val id: String,
    val boardId: String,
    val name: String,
    val ownerKey: String,
    val createdAt: Long,
    val expiresAt: Long,
    val active: Boolean,
    val messageCount: Int,
)

data class MailboxEnvelope(
    val v: Int,
    val alg: String,
    val kdf: String,
    val cipher: String,
    val epk: String,
    val salt: String,
    val iv: String,
    val ciphertext: String,
)

data class MailboxMessage(
    val id: String,
    val mailboxId: String,
    val boardId: String,
    val createdAt: Long,
    val envelope: MailboxEnvelope,
)

data class MailboxTopUpOption(
    val amountMicros: Long,
    val label: String,
)

data class MailboxFunding(
    val provider: String = "",
    val label: String = "Demo mode — no real charge",
    val real: Boolean = false,
    val currency: String = "USD",
    val topUpOptions: List<MailboxTopUpOption> = emptyList(),
)

data class MailboxWallet(
    val walletId: String,
    val balanceMicros: Long,
    val currency: String,
    val trialMicros: Long,
    val priceMicros: Long,
    val periodDays: Int,
    val funding: MailboxFunding = MailboxFunding(),
)

data class MailboxTopUp(
    val ok: Boolean = false,
    val error: String = "",
    val wallet: MailboxWallet? = null,
    val redirectUrl: String = "",
    val paid: Boolean = false,
)

data class MailboxAction(
    val ok: Boolean,
    val error: String = "",
    val mailbox: Mailbox? = null,
    val wallet: MailboxWallet? = null,
)
