package com.foodienod.usamap.core

import arrow.core.Either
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

class RelayFreenetTransport(
    baseUrl: String,
    private val contract: UsaContract,
    private val relayPath: String = contract.freenet.relayPath,
    private val mediaPath: String = "/api/usa/media",
) : FreenetTransport {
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
}
