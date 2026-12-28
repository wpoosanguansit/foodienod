import Foundation
import Bow
import CryptoKit
import CommonCrypto

/// Derived key plus the salt/iterations stored in the envelope.
public struct PreparedKey {
    public let key: SymmetricKey
    public let salt: Data
    public let iterations: Int
}

public struct OpenPayload {
    public let payloadJSON: String
    public let key: SymmetricKey
}

public struct EncryptedBytes {
    public let iv: String
    public let bytes: Data
}

/// Client-side sealing: PBKDF2-SHA256 derives an AES-256-GCM key from the
/// passphrase; payload JSON and media bytes are encrypted on the device with
/// that key. The format matches components/usa-map/web/zk.ts and the Android
/// core, so sealed posts open across platforms.
public enum UsaZk {
    private static func randomBytes(_ count: Int) -> Data {
        var bytes = [UInt8](repeating: 0, count: count)
        _ = SecRandomCopyBytes(kSecRandomDefault, count, &bytes)
        return Data(bytes)
    }

    private static func deriveKey(
        passphrase: String,
        salt: Data,
        iterations: Int,
        keyBits: Int
    ) -> Either<UsaError, SymmetricKey> {
        let length = keyBits / 8
        var derived = [UInt8](repeating: 0, count: length)
        let passwordBytes = Array(passphrase.utf8)
        let status: Int32 = salt.withUnsafeBytes { saltBuffer in
            passwordBytes.withUnsafeBytes { passwordBuffer in
                let passwordPtr = passwordBuffer.bindMemory(to: Int8.self).baseAddress
                let saltPtr = saltBuffer.bindMemory(to: UInt8.self).baseAddress
                return CCKeyDerivationPBKDF(
                    CCPBKDFAlgorithm(kCCPBKDF2),
                    passwordPtr,
                    passwordBytes.count,
                    saltPtr,
                    salt.count,
                    CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256),
                    UInt32(iterations),
                    &derived,
                    length
                )
            }
        }
        guard status == kCCSuccess else {
            return Either.left(UsaError("Could not derive the sealing key."))
        }
        return Either.right(SymmetricKey(data: Data(derived)))
    }

    public static func prepareKey(passphrase: String, contract: UsaContract) -> Either<UsaError, PreparedKey> {
        guard passphrase.count >= 8 else {
            return Either.left(UsaError("Use a passphrase of at least 8 characters."))
        }
        let salt = randomBytes(contract.zk.saltBytes)
        return deriveKey(
            passphrase: passphrase,
            salt: salt,
            iterations: contract.zk.iterations,
            keyBits: contract.zk.keyBits
        ).fold({ Either.left($0) }, { key in
            Either.right(PreparedKey(key: key, salt: salt, iterations: contract.zk.iterations))
        })
    }

    public static func sealPayloadWithKey(
        _ prepared: PreparedKey,
        payloadJSON: String,
        contract: UsaContract
    ) -> Either<UsaError, ZkEnvelope> {
        do {
            let nonce = AES.GCM.Nonce()
            let nonceData = nonce.withUnsafeBytes { Data($0) }
            let sealed = try AES.GCM.seal(Data(payloadJSON.utf8), using: prepared.key, nonce: nonce)
            var combined = sealed.ciphertext
            combined.append(sealed.tag)
            return Either.right(
                ZkEnvelope(
                    v: contract.zk.envelopeVersion,
                    kdf: contract.zk.kdf,
                    iterations: prepared.iterations,
                    salt: prepared.salt.base64EncodedString(),
                    iv: nonceData.base64EncodedString(),
                    ciphertext: combined.base64EncodedString()
                )
            )
        } catch {
            return Either.left(UsaError("Could not seal the post: \(error.localizedDescription)"))
        }
    }

    public static func sealPayload(
        passphrase: String,
        payloadJSON: String,
        contract: UsaContract
    ) -> Either<UsaError, ZkEnvelope> {
        prepareKey(passphrase: passphrase, contract: contract).fold({ Either.left($0) }, { prepared in
            sealPayloadWithKey(prepared, payloadJSON: payloadJSON, contract: contract)
        })
    }

    public static func openPayload(
        passphrase: String,
        envelope: ZkEnvelope,
        contract: UsaContract
    ) -> Either<UsaError, OpenPayload> {
        guard passphrase.count >= 8 else {
            return Either.left(UsaError("Use a passphrase of at least 8 characters."))
        }
        guard let salt = Data(base64Encoded: envelope.salt),
              let nonceData = Data(base64Encoded: envelope.iv),
              var combined = Data(base64Encoded: envelope.ciphertext) else {
            return Either.left(UsaError("This sealed post is damaged."))
        }
        let iterations = envelope.iterations >= 1000 ? envelope.iterations : contract.zk.iterations
        return deriveKey(
            passphrase: passphrase,
            salt: salt,
            iterations: iterations,
            keyBits: contract.zk.keyBits
        ).fold({ Either.left($0) }, { key in
            guard combined.count > 16 else {
                return Either<UsaError, OpenPayload>.left(UsaError("This sealed post is damaged."))
            }
            let tag = combined.suffix(16)
            let ciphertext = combined.prefix(combined.count - 16)
            do {
                let nonce = try AES.GCM.Nonce(data: nonceData)
                let box = try AES.GCM.SealedBox(nonce: nonce, ciphertext: ciphertext, tag: tag)
                let plain = try AES.GCM.open(box, using: key)
                guard let json = String(data: plain, encoding: .utf8) else {
                    return Either<UsaError, OpenPayload>.left(UsaError("This sealed post is damaged."))
                }
                return Either<UsaError, OpenPayload>.right(OpenPayload(payloadJSON: json, key: key))
            } catch {
                return Either<UsaError, OpenPayload>.left(UsaError("The passphrase did not open this post."))
            }
        })
    }

    public static func encryptBytes(_ key: SymmetricKey, bytes: Data, ivBytes: Int = 12) -> Either<UsaError, EncryptedBytes> {
        do {
            let nonce = AES.GCM.Nonce()
            let nonceData = nonce.withUnsafeBytes { Data($0) }
            let sealed = try AES.GCM.seal(bytes, using: key, nonce: nonce)
            var combined = sealed.ciphertext
            combined.append(sealed.tag)
            return Either.right(EncryptedBytes(iv: nonceData.base64EncodedString(), bytes: combined))
        } catch {
            return Either.left(UsaError("Could not encrypt the media: \(error.localizedDescription)"))
        }
    }

    public static func decryptBytes(_ key: SymmetricKey, ivBase64: String, bytes: Data) -> Either<UsaError, Data> {
        guard let nonceData = Data(base64Encoded: ivBase64), bytes.count > 16 else {
            return Either.left(UsaError("Could not decrypt the media."))
        }
        do {
            let nonce = try AES.GCM.Nonce(data: nonceData)
            let tag = bytes.suffix(16)
            let ciphertext = bytes.prefix(bytes.count - 16)
            let box = try AES.GCM.SealedBox(nonce: nonce, ciphertext: ciphertext, tag: tag)
            return Either.right(try AES.GCM.open(box, using: key))
        } catch {
            return Either.left(UsaError("Could not decrypt the media."))
        }
    }
}
