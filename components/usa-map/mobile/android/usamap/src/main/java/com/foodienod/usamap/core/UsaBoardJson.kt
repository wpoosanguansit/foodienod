package com.foodienod.usamap.core

import org.json.JSONArray
import org.json.JSONObject

/** JSON conversion for board posts and board state, in the relay wire format. */
object UsaBoardJson {
    fun envelopeToJson(envelope: ZkEnvelope): JSONObject = JSONObject()
        .put("v", envelope.v)
        .put("kind", "zk")
        .put("kdf", envelope.kdf)
        .put("iterations", envelope.iterations)
        .put("salt", envelope.salt)
        .put("iv", envelope.iv)
        .put("ciphertext", envelope.ciphertext)

    fun envelopeFromJson(obj: JSONObject?): ZkEnvelope? {
        if (obj == null) return null
        if (obj.optString("kind", "") != "zk") return null
        val v = obj.optInt("v", -1)
        val iterations = obj.optInt("iterations", -1)
        val salt = obj.optString("salt", "")
        val iv = obj.optString("iv", "")
        val ciphertext = obj.optString("ciphertext", "")
        val kdf = obj.optString("kdf", "")
        return ZkEnvelope(v, kdf, iterations, salt, iv, ciphertext)
    }

    fun postToJson(post: BoardPost): JSONObject {
        val payload = if (post.visibility == PostVisibility.ZK && post.envelope != null) {
            envelopeToJson(post.envelope)
        } else {
            JSONObject()
                .put("kind", (post.kind ?: PostKind.NOTE).wire)
                .put("text", post.text)
                .also { obj ->
                    post.media?.let { media ->
                        obj.put(
                            "media",
                            JSONObject().put("id", media.id).put("mime", media.mime).put("size", media.size),
                        )
                    }
                }
        }
        return JSONObject()
            .put("id", post.id)
            .put("boardId", post.boardId)
            .put("createdAt", post.createdAt)
            .put("author", post.author)
            .put("visibility", post.visibility.wire)
            .put("payload", payload)
    }

    /** Plain post fields only, so untrusted input cannot add extra keys. */
    fun cleanPost(raw: JSONObject?, contract: UsaContract): BoardPost? {
        if (raw == null) return null
        val id = raw.optString("id", "").take(80)
        val boardId = raw.optString("boardId", "")
        if (id.isEmpty() || !UsaRules.isValidBoardId(boardId)) return null
        val visibility = PostVisibility.fromWire(raw.optString("visibility", "")) ?: return null
        if (!raw.has("createdAt") || raw.isNull("createdAt")) return null
        val createdAt = raw.optLong("createdAt", Long.MIN_VALUE)
        if (createdAt == Long.MIN_VALUE) return null
        val payload = raw.optJSONObject("payload") ?: return null
        val author = raw.optString("author", "").take(40)
        if (visibility == PostVisibility.ZK) {
            val envelope = envelopeFromJson(payload) ?: return null
            if (!UsaRules.isZkEnvelope(envelope, contract)) return null
            return BoardPost(id, boardId, createdAt, author, visibility, envelope = envelope)
        }
        val kind = PostKind.fromWire(payload.optString("kind", "")) ?: return null
        val text = payload.optString("text", "").take(400)
        val mediaObj = payload.optJSONObject("media")
        var media: MediaRef? = null
        if (mediaObj != null) {
            val mediaId = mediaObj.optString("id", "")
            val mime = mediaObj.optString("mime", "")
            if (mediaId.isNotEmpty() && mime.isNotEmpty() && mediaObj.has("size")) {
                media = MediaRef(mediaId.take(80), mime, mediaObj.optLong("size", 0L))
            }
        }
        return BoardPost(id, boardId, createdAt, author, visibility, kind = kind, text = text, media = media)
    }

    fun postFromJson(raw: JSONObject?, contract: UsaContract): BoardPost? = cleanPost(raw, contract)

    fun boardStateToJson(state: BoardState): JSONObject {
        val posts = JSONArray()
        for (post in state.posts) posts.put(postToJson(post))
        return JSONObject()
            .put("version", state.version)
            .put("boardId", state.boardId)
            .put("updatedAt", state.updatedAt)
            .put("posts", posts)
            .put("transport", state.transport)
    }

    fun boardStateFromJson(body: JSONObject, boardId: String, contract: UsaContract): BoardState {
        val posts = ArrayList<BoardPost>()
        val array = body.optJSONArray("posts")
        if (array != null) {
            for (i in 0 until array.length()) {
                cleanPost(array.optJSONObject(i), contract)?.let { posts.add(it) }
            }
        }
        return BoardState(
            version = body.optInt("version", contract.freenet.stateVersion),
            boardId = body.optString("boardId", boardId),
            updatedAt = body.optLong("updatedAt", 0L),
            posts = posts,
            transport = body.optString("transport", "local-mirror"),
        )
    }
}
