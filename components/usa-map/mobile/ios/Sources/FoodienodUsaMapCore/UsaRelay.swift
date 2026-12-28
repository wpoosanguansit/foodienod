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
