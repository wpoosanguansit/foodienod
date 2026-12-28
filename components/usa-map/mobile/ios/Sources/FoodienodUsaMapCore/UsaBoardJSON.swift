import Foundation

/// JSON conversion for board posts and board state in the relay wire format.
public enum UsaBoardJSON {
    public static func envelopeToDict(_ envelope: ZkEnvelope) -> [String: Any] {
        [
            "v": envelope.v,
            "kind": "zk",
            "kdf": envelope.kdf,
            "iterations": envelope.iterations,
            "salt": envelope.salt,
            "iv": envelope.iv,
            "ciphertext": envelope.ciphertext
        ]
    }

    public static func envelopeFromDict(_ value: Any?) -> ZkEnvelope? {
        guard let obj = value as? [String: Any] else { return nil }
        guard (obj["kind"] as? String) == "zk" else { return nil }
        guard let v = intValue(obj["v"]),
              let iterations = intValue(obj["iterations"]),
              let salt = obj["salt"] as? String,
              let iv = obj["iv"] as? String,
              let ciphertext = obj["ciphertext"] as? String,
              let kdf = obj["kdf"] as? String else {
            return nil
        }
        return ZkEnvelope(
            v: v,
            kdf: kdf,
            iterations: iterations,
            salt: salt,
            iv: iv,
            ciphertext: ciphertext
        )
    }

    public static func postToDict(_ post: BoardPost) -> [String: Any] {
        let payload: [String: Any]
        if post.visibility == .zk, let envelope = post.envelope {
            payload = envelopeToDict(envelope)
        } else {
            var plain: [String: Any] = [
                "kind": (post.kind ?? .note).rawValue,
                "text": post.text
            ]
            if let media = post.media {
                plain["media"] = ["id": media.id, "mime": media.mime, "size": media.size]
            }
            payload = plain
        }
        return [
            "id": post.id,
            "boardId": post.boardId,
            "createdAt": post.createdAt,
            "author": post.author,
            "visibility": post.visibility.rawValue,
            "payload": payload
        ]
    }

    public static func postToJSONData(_ post: BoardPost) -> Data? {
        try? JSONSerialization.data(withJSONObject: postToDict(post), options: [])
    }

    private static func intValue(_ value: Any?) -> Int? {
        if let number = value as? NSNumber { return number.intValue }
        if let int = value as? Int { return int }
        return nil
    }

    private static func int64Value(_ value: Any?) -> Int64? {
        if let number = value as? NSNumber { return number.int64Value }
        if let int = value as? Int64 { return int }
        if let int = value as? Int { return Int64(int) }
        return nil
    }

    private static func doubleValue(_ value: Any?) -> Double? {
        guard let number = value as? NSNumber, number.doubleValue.isFinite else { return nil }
        return number.doubleValue
    }

    /// Plain post fields only, so untrusted input cannot add extra keys.
    public static func cleanPost(_ raw: Any?, contract: UsaContract) -> BoardPost? {
        guard let obj = raw as? [String: Any] else { return nil }
        let rawId = (obj["id"] as? String) ?? ""
        let id = String(rawId.prefix(80))
        let boardId = (obj["boardId"] as? String) ?? ""
        if id.isEmpty || !UsaRules.isValidBoardId(boardId) { return nil }
        guard let visibility = PostVisibility(rawValue: (obj["visibility"] as? String) ?? "") else { return nil }
        guard let createdAt = int64Value(obj["createdAt"]) else { return nil }
        guard let payload = obj["payload"] as? [String: Any] else { return nil }
        let author = String(((obj["author"] as? String) ?? "").prefix(40))
        if visibility == .zk {
            guard let envelope = envelopeFromDict(payload) else { return nil }
            if !UsaRules.isZkEnvelope(envelope, contract) { return nil }
            return BoardPost(
                id: id,
                boardId: boardId,
                createdAt: createdAt,
                author: author,
                visibility: visibility,
                envelope: envelope
            )
        }
        guard let kind = PostKind(rawValue: (payload["kind"] as? String) ?? "") else { return nil }
        let text = String(((payload["text"] as? String) ?? "").prefix(400))
        var media: MediaRef?
        if let mediaObj = payload["media"] as? [String: Any],
           let mediaId = mediaObj["id"] as? String,
           let mime = mediaObj["mime"] as? String,
           !mediaId.isEmpty,
           !mime.isEmpty,
           let size = intValue(mediaObj["size"]) {
            media = MediaRef(id: String(mediaId.prefix(80)), mime: mime, size: size)
        }
        return BoardPost(
            id: id,
            boardId: boardId,
            createdAt: createdAt,
            author: author,
            visibility: visibility,
            kind: kind,
            text: text,
            media: media
        )
    }

    public static func boardStateToDict(_ state: BoardState) -> [String: Any] {
        [
            "version": state.version,
            "boardId": state.boardId,
            "updatedAt": state.updatedAt,
            "posts": state.posts.map { postToDict($0) },
            "transport": state.transport
        ]
    }

    public static func boardState(from data: Data, boardId: String, contract: UsaContract) -> BoardState? {
        guard let root = (try? JSONSerialization.jsonObject(with: data, options: [])) as? [String: Any] else {
            return nil
        }
        var posts: [BoardPost] = []
        if let rawPosts = root["posts"] as? [Any] {
            for raw in rawPosts {
                if let post = cleanPost(raw, contract: contract) {
                    posts.append(post)
                }
            }
        }
        return BoardState(
            version: intValue(root["version"]) ?? contract.freenet.stateVersion,
            boardId: (root["boardId"] as? String) ?? boardId,
            updatedAt: int64Value(root["updatedAt"]) ?? 0,
            posts: posts,
            transport: (root["transport"] as? String) ?? "local-mirror"
        )
    }
}
