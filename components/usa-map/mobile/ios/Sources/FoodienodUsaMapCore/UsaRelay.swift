import Foundation
import Bow

/// Freenet transport for boards. The default adapter talks to the relay at
/// `contract.freenet.relayPath`; the relay is the Freenet bridge that holds
/// the board contract state and media. A direct Freenet node transport can
/// replace it without changing the map UI.
public protocol FreenetTransport {
    func fetchBoard(boardId: String) -> Either<UsaError, BoardState>
    func publishPost(_ post: BoardPost) -> Either<UsaError, BoardState>
    func uploadMedia(_ bytes: Data, mediaId: String, mime: String, encrypted: Bool, originalSize: Int) -> Either<UsaError, MediaRef>
    func fetchMedia(mediaId: String) -> Either<UsaError, Data>
}

private final class ResponseBox: @unchecked Sendable {
    var value: Either<UsaError, (Int, Data)> = Either.left(UsaError("Network error"))
}

public final class RelayFreenetTransport: FreenetTransport {
    private let baseURL: URL
    private let contract: UsaContract
    private let session: URLSession
    private let relayPath: String
    private let mediaPath: String

    public init(
        baseURL: URL,
        contract: UsaContract,
        session: URLSession = .shared,
        relayPath: String? = nil,
        mediaPath: String = "/api/usa/media"
    ) {
        self.baseURL = baseURL
        self.contract = contract
        self.session = session
        self.relayPath = relayPath ?? contract.freenet.relayPath
        self.mediaPath = mediaPath
    }

    private func encoded(_ value: String) -> String {
        value.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-_.~"))) ?? value
    }

    private func run(_ request: URLRequest) -> Either<UsaError, (Int, Data)> {
        let semaphore = DispatchSemaphore(value: 0)
        let box = ResponseBox()
        session.dataTask(with: request) { data, response, error in
            if let error = error {
                box.value = Either.left(UsaError(error.localizedDescription))
            } else if let http = response as? HTTPURLResponse {
                box.value = Either.right((http.statusCode, data ?? Data()))
            }
            semaphore.signal()
        }.resume()
        _ = semaphore.wait(timeout: .now() + 20)
        return box.value
    }

    private func parseState(boardId: String, data: Data) -> Either<UsaError, BoardState> {
        guard let state = UsaBoardJSON.boardState(from: data, boardId: boardId, contract: contract) else {
            return Either.left(UsaError("The relay sent an invalid board."))
        }
        return Either.right(state)
    }

    public func fetchBoard(boardId: String) -> Either<UsaError, BoardState> {
        let url = baseURL.appendingPathComponent("\(relayPath)/\(encoded(boardId))")
        var request = URLRequest(url: url, timeoutInterval: 12)
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return run(request).fold({ Either.left($0) }, { result in
            let (code, data) = result
            if !(200...299).contains(code) {
                return Either.left(UsaError("Relay returned \(code)."))
            }
            return parseState(boardId: boardId, data: data)
        })
    }

    public func publishPost(_ post: BoardPost) -> Either<UsaError, BoardState> {
        let url = baseURL.appendingPathComponent("\(relayPath)/\(encoded(post.boardId))")
        var request = URLRequest(url: url, timeoutInterval: 12)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = UsaBoardJSON.postToJSONData(post)
        return run(request).fold({ Either.left($0) }, { result in
            let (code, data) = result
            if !(200...299).contains(code) {
                return Either.left(UsaError("Relay returned \(code)."))
            }
            return parseState(boardId: post.boardId, data: data)
        })
    }

    public func uploadMedia(
        _ bytes: Data,
        mediaId: String,
        mime: String,
        encrypted: Bool,
        originalSize: Int
    ) -> Either<UsaError, MediaRef> {
        let url = baseURL.appendingPathComponent(mediaPath)
        var request = URLRequest(url: url, timeoutInterval: 30)
        request.httpMethod = "POST"
        request.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(mediaId, forHTTPHeaderField: "X-Media-Id")
        request.setValue(mime, forHTTPHeaderField: "X-Media-Mime")
        request.setValue(encrypted ? "1" : "0", forHTTPHeaderField: "X-Media-Encrypted")
        request.httpBody = bytes
        return run(request).fold({ Either.left($0) }, { result in
            let (code, data) = result
            if !(200...299).contains(code) {
                return Either.left(UsaError("Media upload failed (\(code))."))
            }
            guard let saved = (try? JSONSerialization.jsonObject(with: data, options: [])) as? [String: Any] else {
                return Either.left(UsaError("The relay sent invalid media info."))
            }
            let id = (saved["id"] as? String) ?? mediaId
            return Either.right(MediaRef(id: id, mime: mime, size: originalSize))
        })
    }

    public func fetchMedia(mediaId: String) -> Either<UsaError, Data> {
        let url = baseURL.appendingPathComponent("\(mediaPath)/\(encoded(mediaId))")
        var request = URLRequest(url: url, timeoutInterval: 20)
        request.httpMethod = "GET"
        return run(request).fold({ Either.left($0) }, { result in
            let (code, data) = result
            if !(200...299).contains(code) {
                return Either.left(UsaError("Media not found (\(code))."))
            }
            return Either.right(data)
        })
    }
}

/// Personal mailbox relay calls (P-070).
public protocol MailboxTransport {
    func fetchWallet(walletId: String) -> Either<UsaError, MailboxWallet>
    func topUpWallet(walletId: String, amountMicros: Int64) -> Either<UsaError, MailboxTopUp>
    func createMailbox(boardId: String, name: String, ownerKey: String, renewToken: String, walletId: String) -> Either<UsaError, MailboxRecord>
    func renewMailbox(mailboxId: String, renewToken: String, walletId: String) -> Either<UsaError, MailboxRecord>
    func fetchMailboxes(boardId: String) -> Either<UsaError, [MailboxRecord]>
    func fetchMailboxMessages(mailboxId: String) -> Either<UsaError, [MailboxMessage]>
    func sendMailboxMessage(mailboxId: String, envelope: MailboxEnvelope, lng: Double, lat: Double) -> Either<UsaError, MailboxMessage>
}

extension RelayFreenetTransport: MailboxTransport {
    private var baseString: String {
        var text = baseURL.absoluteString
        while text.hasSuffix("/") { text.removeLast() }
        return text
    }

    private func mailboxCall(_ method: String, _ path: String, _ payload: [String: Any]? = nil) -> Either<UsaError, (Int, [String: Any])> {
        guard let url = URL(string: baseString + path) else {
            return Either.left(UsaError("The relay address is not valid."))
        }
        var request = URLRequest(url: url, timeoutInterval: 20)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let payload = payload {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try? JSONSerialization.data(withJSONObject: payload, options: [])
        }
        return run(request).fold({ Either.left($0) }, { result in
            let (code, data) = result
            let obj = ((try? JSONSerialization.jsonObject(with: data, options: [])) as? [String: Any]) ?? [:]
            return Either.right((code, obj))
        })
    }

    private func mailboxFailure(_ code: Int, _ obj: [String: Any]) -> UsaError {
        UsaError((obj["error"] as? String) ?? "Relay returned \(code).")
    }

    private func int64(_ value: Any?) -> Int64 {
        if let number = value as? NSNumber { return number.int64Value }
        if let value = value as? Int64 { return value }
        if let value = value as? Int { return Int64(value) }
        return 0
    }

    private func parseWallet(_ obj: [String: Any]) -> MailboxWallet {
        let fundingObj = (obj["funding"] as? [String: Any]) ?? [:]
        let optionRows = (fundingObj["topUpOptions"] as? [[String: Any]]) ?? []
        let funding = MailboxFunding(
            provider: (fundingObj["provider"] as? String) ?? "",
            label: (fundingObj["label"] as? String) ?? "Demo mode — no real charge",
            real: (fundingObj["real"] as? Bool) ?? false,
            currency: (fundingObj["currency"] as? String) ?? "USD",
            topUpOptions: optionRows.map {
                MailboxTopUpOption(
                    amountMicros: int64($0["amountMicros"]),
                    label: ($0["label"] as? String) ?? ""
                )
            }
        )
        return MailboxWallet(
            walletId: (obj["walletId"] as? String) ?? "",
            balanceMicros: int64(obj["balanceMicros"]),
            currency: (obj["currency"] as? String) ?? "USD",
            trialMicros: int64(obj["trialMicros"]),
            priceMicros: int64(obj["priceMicros"]),
            periodDays: Int(int64(obj["periodDays"])),
            funding: funding
        )
    }

    private func parseMailbox(_ obj: [String: Any]) -> MailboxRecord {
        MailboxRecord(
            id: (obj["id"] as? String) ?? "",
            boardId: (obj["boardId"] as? String) ?? "",
            name: (obj["name"] as? String) ?? "",
            ownerKey: (obj["ownerKey"] as? String) ?? "",
            createdAt: int64(obj["createdAt"]),
            expiresAt: int64(obj["expiresAt"]),
            active: (obj["active"] as? Bool) ?? false,
            messageCount: Int(int64(obj["messageCount"]))
        )
    }

    private func parseMessage(_ obj: [String: Any]) -> MailboxMessage {
        let env = (obj["envelope"] as? [String: Any]) ?? [:]
        return MailboxMessage(
            id: (obj["id"] as? String) ?? "",
            mailboxId: (obj["mailboxId"] as? String) ?? "",
            boardId: (obj["boardId"] as? String) ?? "",
            createdAt: int64(obj["createdAt"]),
            envelope: MailboxEnvelope(
                v: Int(int64(env["v"])),
                alg: (env["alg"] as? String) ?? "",
                kdf: (env["kdf"] as? String) ?? "",
                cipher: (env["cipher"] as? String) ?? "",
                epk: (env["epk"] as? String) ?? "",
                salt: (env["salt"] as? String) ?? "",
                iv: (env["iv"] as? String) ?? "",
                ciphertext: (env["ciphertext"] as? String) ?? ""
            )
        )
    }

    public func fetchWallet(walletId: String) -> Either<UsaError, MailboxWallet> {
        mailboxCall("POST", "/api/usa/mailboxes/wallet", ["walletId": walletId]).fold({ Either.left($0) }, { code, obj in
            guard (200...299).contains(code), let wallet = obj["wallet"] as? [String: Any] else {
                return Either.left(self.mailboxFailure(code, obj))
            }
            return Either.right(self.parseWallet(wallet))
        })
    }

    public func topUpWallet(walletId: String, amountMicros: Int64) -> Either<UsaError, MailboxTopUp> {
        mailboxCall("POST", "/api/usa/mailboxes/wallet/topup", ["walletId": walletId, "amountMicros": amountMicros]).fold({ Either.left($0) }, { code, obj in
            guard (200...299).contains(code) else { return Either.left(self.mailboxFailure(code, obj)) }
            let wallet = (obj["wallet"] as? [String: Any]).map { self.parseWallet($0) }
            return Either.right(MailboxTopUp(
                ok: (obj["ok"] as? Bool) ?? false,
                error: (obj["error"] as? String) ?? "",
                wallet: wallet,
                redirectUrl: (obj["redirectUrl"] as? String) ?? "",
                paid: (obj["paid"] as? Bool) ?? false
            ))
        })
    }

    public func createMailbox(boardId: String, name: String, ownerKey: String, renewToken: String, walletId: String) -> Either<UsaError, MailboxRecord> {
        mailboxCall("POST", "/api/usa/mailboxes/create", [
            "boardId": boardId, "name": name, "ownerKey": ownerKey, "renewToken": renewToken, "walletId": walletId
        ]).fold({ Either.left($0) }, { code, obj in
            guard (200...299).contains(code), let mailbox = obj["mailbox"] as? [String: Any] else {
                return Either.left(self.mailboxFailure(code, obj))
            }
            return Either.right(self.parseMailbox(mailbox))
        })
    }

    public func renewMailbox(mailboxId: String, renewToken: String, walletId: String) -> Either<UsaError, MailboxRecord> {
        mailboxCall("POST", "/api/usa/mailboxes/renew", [
            "mailboxId": mailboxId, "renewToken": renewToken, "walletId": walletId
        ]).fold({ Either.left($0) }, { code, obj in
            guard (200...299).contains(code), let mailbox = obj["mailbox"] as? [String: Any] else {
                return Either.left(self.mailboxFailure(code, obj))
            }
            return Either.right(self.parseMailbox(mailbox))
        })
    }

    public func fetchMailboxes(boardId: String) -> Either<UsaError, [MailboxRecord]> {
        mailboxCall("GET", "/api/usa/mailboxes?boardId=\(encoded(boardId))").fold({ Either.left($0) }, { code, obj in
            guard (200...299).contains(code) else { return Either.left(self.mailboxFailure(code, obj)) }
            let rows = (obj["mailboxes"] as? [[String: Any]]) ?? []
            return Either.right(rows.map { self.parseMailbox($0) })
        })
    }

    public func fetchMailboxMessages(mailboxId: String) -> Either<UsaError, [MailboxMessage]> {
        mailboxCall("GET", "/api/usa/mailboxes/\(encoded(mailboxId))/messages").fold({ Either.left($0) }, { code, obj in
            guard (200...299).contains(code) else { return Either.left(self.mailboxFailure(code, obj)) }
            let rows = (obj["messages"] as? [[String: Any]]) ?? []
            return Either.right(rows.map { self.parseMessage($0) })
        })
    }

    public func sendMailboxMessage(mailboxId: String, envelope: MailboxEnvelope, lng: Double, lat: Double) -> Either<UsaError, MailboxMessage> {
        let env: [String: Any] = [
            "v": envelope.v, "alg": envelope.alg, "kdf": envelope.kdf, "cipher": envelope.cipher,
            "epk": envelope.epk, "salt": envelope.salt, "iv": envelope.iv, "ciphertext": envelope.ciphertext
        ]
        return mailboxCall("POST", "/api/usa/mailboxes/\(encoded(mailboxId))/messages", [
            "envelope": env, "lng": lng, "lat": lat
        ]).fold({ Either.left($0) }, { code, obj in
            guard (200...299).contains(code), let message = obj["message"] as? [String: Any] else {
                return Either.left(self.mailboxFailure(code, obj))
            }
            return Either.right(self.parseMessage(message))
        })
    }
}
