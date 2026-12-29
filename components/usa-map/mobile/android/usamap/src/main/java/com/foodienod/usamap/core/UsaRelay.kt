package com.foodienod.usamap.core

import arrow.core.Either
import arrow.core.flatMap
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import org.json.JSONObject

/**
 * Freenet transport for boards. The default adapter talks to the relay at
 * `contract.freenet.relayPath`; the relay is the Freenet bridge that holds the
 * board contract state and media. A direct Freenet node transport can replace
 * it without changing the map UI.
 */
interface FreenetTransport {
    fun fetchBoard(boardId: String): Either<UsaError, BoardState>
    fun publishPost(post: BoardPost): Either<UsaError, BoardState>
    fun uploadMedia(
        bytes: ByteArray,
        mediaId: String,
        mime: String,
        encrypted: Boolean,
        originalSize: Long = bytes.size.toLong(),
    ): Either<UsaError, MediaRef>
    fun fetchMedia(mediaId: String): Either<UsaError, ByteArray>
}

interface MailboxTransport {
    fun fetchWallet(walletId: String = ""): Either<UsaError, MailboxWallet>
    fun topUpWallet(walletId: String, amountMicros: Long): Either<UsaError, MailboxTopUp>
    fun createMailbox(boardId: String, name: String, ownerKey: String, renewToken: String, walletId: String): Either<UsaError, MailboxAction>
    fun renewMailbox(mailboxId: String, renewToken: String, walletId: String): Either<UsaError, MailboxAction>
    fun fetchMailboxes(boardId: String): Either<UsaError, List<Mailbox>>
    fun fetchMailboxMessages(mailboxId: String): Either<UsaError, List<MailboxMessage>>
    fun sendMailboxMessage(mailboxId: String, envelope: MailboxEnvelope, lng: Double, lat: Double): Either<UsaError, MailboxMessage>
}

class RelayFreenetTransport(
    baseUrl: String,
    private val contract: UsaContract,
    private val relayPath: String = contract.freenet.relayPath,
    private val mediaPath: String = "/api/usa/media",
) : FreenetTransport, MailboxTransport {
    private val base: String = baseUrl.trimEnd('/')

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8").replace("+", "%20")

    private fun request(
        method: String,
        url: String,
        headers: Map<String, String> = emptyMap(),
        body: ByteArray? = null,
    ): Either<UsaError, Pair<Int, ByteArray>> {
        return try {
            val connection = URL(url).openConnection() as HttpURLConnection
            connection.requestMethod = method
            connection.connectTimeout = 8000
            connection.readTimeout = 12000
            for ((key, value) in headers) connection.setRequestProperty(key, value)
            if (body != null) {
                connection.doOutput = true
                connection.setFixedLengthStreamingMode(body.size)
                connection.outputStream.use { it.write(body) }
            }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val bytes = stream?.use { it.readBytes() } ?: ByteArray(0)
            connection.disconnect()
            Either.Right(Pair(code, bytes))
        } catch (error: Exception) {
            Either.Left(UsaError(error.message ?: "Network error"))
        }
    }

    private fun parseState(boardId: String, bytes: ByteArray): Either<UsaError, BoardState> {
        return try {
            val body = JSONObject(String(bytes, Charsets.UTF_8))
            Either.Right(UsaBoardJson.boardStateFromJson(body, boardId, contract))
        } catch (error: Exception) {
            Either.Left(UsaError("The relay sent an invalid board."))
        }
    }

    override fun fetchBoard(boardId: String): Either<UsaError, BoardState> {
        val url = "$base$relayPath/${encode(boardId)}"
        return when (val result = request("GET", url, mapOf("Accept" to "application/json"))) {
            is Either.Left -> result
            is Either.Right -> {
                val (code, bytes) = result.value
                if (code !in 200..299) Either.Left(UsaError("Relay returned $code."))
                else parseState(boardId, bytes)
            }
        }
    }

    override fun publishPost(post: BoardPost): Either<UsaError, BoardState> {
        val url = "$base$relayPath/${encode(post.boardId)}"
        val body = UsaBoardJson.postToJson(post).toString().toByteArray(Charsets.UTF_8)
        val headers = mapOf("Content-Type" to "application/json", "Accept" to "application/json")
        return when (val result = request("POST", url, headers, body)) {
            is Either.Left -> result
            is Either.Right -> {
                val (code, bytes) = result.value
                if (code !in 200..299) Either.Left(UsaError("Relay returned $code."))
                else parseState(post.boardId, bytes)
            }
        }
    }

    override fun uploadMedia(
        bytes: ByteArray,
        mediaId: String,
        mime: String,
        encrypted: Boolean,
        originalSize: Long,
    ): Either<UsaError, MediaRef> {
        val url = "$base$mediaPath"
        val headers = mapOf(
            "Content-Type" to "application/octet-stream",
            "Accept" to "application/json",
            "X-Media-Id" to mediaId,
            "X-Media-Mime" to mime,
            "X-Media-Encrypted" to if (encrypted) "1" else "0",
        )
        return when (val result = request("POST", url, headers, bytes)) {
            is Either.Left -> result
            is Either.Right -> {
                val (code, response) = result.value
                if (code !in 200..299) {
                    Either.Left(UsaError("Media upload failed ($code)."))
                } else {
                    try {
                        val saved = JSONObject(String(response, Charsets.UTF_8))
                        Either.Right(MediaRef(saved.optString("id", mediaId), mime, originalSize))
                    } catch (error: Exception) {
                        Either.Left(UsaError("The relay sent invalid media info."))
                    }
                }
            }
        }
    }

    override fun fetchMedia(mediaId: String): Either<UsaError, ByteArray> {
        val url = "$base$mediaPath/${encode(mediaId)}"
        return when (val result = request("GET", url)) {
            is Either.Left -> result
            is Either.Right -> {
                val (code, bytes) = result.value
                if (code !in 200..299) Either.Left(UsaError("Media not found ($code)."))
                else Either.Right(bytes)
            }
        }
    }

    // ---- Personal mailboxes (P-070) ------------------------------------------

    private fun jsonCall(
        method: String,
        path: String,
        payload: JSONObject? = null,
        okCodes: IntRange = 200..299,
    ): Either<UsaError, JSONObject> {
        val body = payload?.toString()?.toByteArray(Charsets.UTF_8)
        val headers = if (body != null) {
            mapOf("Content-Type" to "application/json", "Accept" to "application/json")
        } else {
            mapOf("Accept" to "application/json")
        }
        return when (val result = request(method, "$base$path", headers, body)) {
            is Either.Left -> result
            is Either.Right -> {
                val (code, bytes) = result.value
                val obj = try {
                    JSONObject(String(bytes, Charsets.UTF_8))
                } catch (_: Exception) {
                    JSONObject()
                }
                if (code in okCodes) Either.Right(obj)
                else Either.Left(UsaError(obj.optString("error", "Relay returned $code.")))
            }
        }
    }

    private fun parseWallet(obj: JSONObject): MailboxWallet = MailboxWallet(
        walletId = obj.optString("walletId", ""),
        balanceMicros = obj.optLong("balanceMicros", 0L),
        currency = obj.optString("currency", "USD"),
        trialMicros = obj.optLong("trialMicros", 0L),
        priceMicros = obj.optLong("priceMicros", 0L),
        periodDays = obj.optInt("periodDays", 30),
        funding = obj.optJSONObject("funding")?.let { funding ->
            val rows = funding.optJSONArray("topUpOptions")
            val options = (0 until (rows?.length() ?: 0)).mapNotNull { index ->
                rows?.optJSONObject(index)?.let { row ->
                    MailboxTopUpOption(
                        amountMicros = row.optLong("amountMicros", 0L),
                        label = row.optString("label", ""),
                    )
                }
            }
            MailboxFunding(
                provider = funding.optString("provider", ""),
                label = funding.optString("label", "Demo mode — no real charge"),
                real = funding.optBoolean("real", false),
                currency = funding.optString("currency", "USD"),
                topUpOptions = options,
            )
        } ?: MailboxFunding(),
    )

    private fun parseMailbox(obj: JSONObject): Mailbox = Mailbox(
        id = obj.optString("id", ""),
        boardId = obj.optString("boardId", ""),
        name = obj.optString("name", ""),
        ownerKey = obj.optString("ownerKey", ""),
        createdAt = obj.optLong("createdAt", 0L),
        expiresAt = obj.optLong("expiresAt", 0L),
        active = obj.optBoolean("active", false),
        messageCount = obj.optInt("messageCount", 0),
    )

    private fun envelopeToJson(envelope: MailboxEnvelope): JSONObject = JSONObject()
        .put("v", envelope.v)
        .put("alg", envelope.alg)
        .put("kdf", envelope.kdf)
        .put("cipher", envelope.cipher)
        .put("epk", envelope.epk)
        .put("salt", envelope.salt)
        .put("iv", envelope.iv)
        .put("ciphertext", envelope.ciphertext)

    private fun parseEnvelope(obj: JSONObject): MailboxEnvelope = MailboxEnvelope(
        v = obj.optInt("v", 1),
        alg = obj.optString("alg", ""),
        kdf = obj.optString("kdf", ""),
        cipher = obj.optString("cipher", ""),
        epk = obj.optString("epk", ""),
        salt = obj.optString("salt", ""),
        iv = obj.optString("iv", ""),
        ciphertext = obj.optString("ciphertext", ""),
    )

    private fun parseMessage(obj: JSONObject): MailboxMessage = MailboxMessage(
        id = obj.optString("id", ""),
        mailboxId = obj.optString("mailboxId", ""),
        boardId = obj.optString("boardId", ""),
        createdAt = obj.optLong("createdAt", 0L),
        envelope = parseEnvelope(obj.optJSONObject("envelope") ?: JSONObject()),
    )

    private fun parseAction(obj: JSONObject): MailboxAction = MailboxAction(
        ok = obj.optBoolean("ok", false),
        error = obj.optString("error", ""),
        mailbox = obj.optJSONObject("mailbox")?.let { parseMailbox(it) },
        wallet = obj.optJSONObject("wallet")?.let { parseWallet(it) },
    )

    private fun <T> parseOrError(block: () -> T): Either<UsaError, T> = try {
        Either.Right(block())
    } catch (error: Exception) {
        Either.Left(UsaError("The relay sent an invalid mailbox response."))
    }

    override fun fetchWallet(walletId: String): Either<UsaError, MailboxWallet> =
        jsonCall("POST", "/api/usa/mailboxes/wallet", JSONObject().put("walletId", walletId))
            .flatMap { obj -> parseOrError { parseWallet(obj.getJSONObject("wallet")) } }

    override fun topUpWallet(walletId: String, amountMicros: Long): Either<UsaError, MailboxTopUp> =
        jsonCall(
            "POST",
            "/api/usa/mailboxes/wallet/topup",
            JSONObject().put("walletId", walletId).put("amountMicros", amountMicros),
            okCodes = 200..299,
        ).flatMap { obj ->
            parseOrError {
                MailboxTopUp(
                    ok = obj.optBoolean("ok", false),
                    error = obj.optString("error", ""),
                    wallet = obj.optJSONObject("wallet")?.let { parseWallet(it) },
                    redirectUrl = obj.optString("redirectUrl", ""),
                    paid = obj.optBoolean("paid", false),
                )
            }
        }

    override fun createMailbox(
        boardId: String,
        name: String,
        ownerKey: String,
        renewToken: String,
        walletId: String,
    ): Either<UsaError, MailboxAction> = jsonCall(
        "POST",
        "/api/usa/mailboxes/create",
        JSONObject()
            .put("boardId", boardId)
            .put("name", name)
            .put("ownerKey", ownerKey)
            .put("renewToken", renewToken)
            .put("walletId", walletId),
        okCodes = 200..299,
    ).flatMap { obj -> parseOrError { parseAction(obj) } }

    override fun renewMailbox(mailboxId: String, renewToken: String, walletId: String): Either<UsaError, MailboxAction> =
        jsonCall(
            "POST",
            "/api/usa/mailboxes/renew",
            JSONObject().put("mailboxId", mailboxId).put("renewToken", renewToken).put("walletId", walletId),
            okCodes = 200..299,
        ).flatMap { obj -> parseOrError { parseAction(obj) } }

    override fun fetchMailboxes(boardId: String): Either<UsaError, List<Mailbox>> =
        jsonCall("GET", "/api/usa/mailboxes?boardId=${encode(boardId)}")
            .flatMap { obj ->
                parseOrError {
                    val array = obj.optJSONArray("mailboxes") ?: org.json.JSONArray()
                    val list = ArrayList<Mailbox>()
                    for (i in 0 until array.length()) list.add(parseMailbox(array.getJSONObject(i)))
                    list
                }
            }

    override fun fetchMailboxMessages(mailboxId: String): Either<UsaError, List<MailboxMessage>> =
        jsonCall("GET", "/api/usa/mailboxes/${encode(mailboxId)}/messages")
            .flatMap { obj ->
                parseOrError {
                    val array = obj.optJSONArray("messages") ?: org.json.JSONArray()
                    val list = ArrayList<MailboxMessage>()
                    for (i in 0 until array.length()) list.add(parseMessage(array.getJSONObject(i)))
                    list
                }
            }

    override fun sendMailboxMessage(
        mailboxId: String,
        envelope: MailboxEnvelope,
        lng: Double,
        lat: Double,
    ): Either<UsaError, MailboxMessage> = jsonCall(
        "POST",
        "/api/usa/mailboxes/${encode(mailboxId)}/messages",
        JSONObject().put("envelope", envelopeToJson(envelope)).put("lng", lng).put("lat", lat),
        okCodes = 200..299,
    ).flatMap { obj ->
        parseOrError { parseMessage(obj.getJSONObject("message")) }
    }

}
