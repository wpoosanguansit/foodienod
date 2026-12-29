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

/// Device mailbox key: raw P-256 key pair and renewal secret.
public struct MailboxIdentity: Equatable {
    public let privateKeyRaw: String
    public let publicKey: String
    public let renewToken: String

    public init(privateKeyRaw: String, publicKey: String, renewToken: String) {
        self.privateKeyRaw = privateKeyRaw
        self.publicKey = publicKey
        self.renewToken = renewToken
    }
}

public struct PreparedMailboxSeal {
    public let key: SymmetricKey
    public let epk: String
    public let salt: String
}

public struct OpenMailboxPayload {
    public let payloadJSON: String
    public let key: SymmetricKey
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

    // MARK: - Personal mailboxes (P-070)
    // Ephemeral ECDH P-256 + HKDF-SHA256 + AES-256-GCM; matches web/mailbox.ts.

    public static func generateMailboxIdentity() -> Either<UsaError, MailboxIdentity> {
        let privateKey = P256.KeyAgreement.PrivateKey()
        let publicKey = privateKey.publicKey.x963Representation
        let identity = MailboxIdentity(
            privateKeyRaw: privateKey.rawRepresentation.base64EncodedString(),
            publicKey: publicKey.base64EncodedString(),
            renewToken: randomBytes(32).base64EncodedString()
        )
        return Either.right(identity)
    }

    /// Sender side: agree a key with the mailbox owner's public key.
    public static func prepareMailboxSeal(ownerKeyBase64: String, contract: UsaContract) -> Either<UsaError, PreparedMailboxSeal> {
        guard let raw = Data(base64Encoded: ownerKeyBase64), raw.count == 65, raw.first == 0x04 else {
            return Either.left(UsaError("The mailbox key is not valid."))
        }
        do {
            let owner = try P256.KeyAgreement.PublicKey(x963Representation: raw)
            let ephemeral = P256.KeyAgreement.PrivateKey()
            let shared = try ephemeral.sharedSecretFromKeyAgreement(with: owner)
            let salt = randomBytes(16)
            let info = Data(contract.mailbox.hkdfInfo.utf8)
            let key = shared.hkdfDerivedSymmetricKey(using: SHA256.self, salt: salt, sharedInfo: info, outputByteCount: 32)
            return Either.right(
                PreparedMailboxSeal(
                    key: key,
                    epk: ephemeral.publicKey.x963Representation.base64EncodedString(),
                    salt: salt.base64EncodedString()
                )
            )
        } catch {
            return Either.left(UsaError("The mailbox key is not valid."))
        }
    }

    /// Encrypt the mailbox payload JSON to the owner's key.
    public static func sealMailboxPayload(
        _ prepared: PreparedMailboxSeal,
        payloadJSON: String,
        contract: UsaContract
    ) -> Either<UsaError, MailboxEnvelope> {
        do {
            let nonce = AES.GCM.Nonce()
            let sealed = try AES.GCM.seal(Data(payloadJSON.utf8), using: prepared.key, nonce: nonce)
            var combined = sealed.ciphertext
            combined.append(sealed.tag)
            let iv = nonce.withUnsafeBytes { Data($0) }
            return Either.right(
                MailboxEnvelope(
                    v: contract.mailbox.envelopeVersion,
                    alg: contract.mailbox.keyAlg,
                    kdf: contract.mailbox.kdf,
                    cipher: contract.mailbox.cipher,
                    epk: prepared.epk,
                    salt: prepared.salt,
                    iv: iv.base64EncodedString(),
                    ciphertext: combined.base64EncodedString()
                )
            )
        } catch {
            return Either.left(UsaError("Could not encrypt the mailbox message."))
        }
    }

    /// Owner side: open an envelope with the device private key.
    public static func openMailboxEnvelope(
        identity: MailboxIdentity,
        envelope: MailboxEnvelope,
        contract: UsaContract
    ) -> Either<UsaError, OpenMailboxPayload> {
        guard envelope.alg == contract.mailbox.keyAlg, envelope.kdf == contract.mailbox.kdf,
              let rawPrivate = Data(base64Encoded: identity.privateKeyRaw),
              let epkData = Data(base64Encoded: envelope.epk), epkData.count == 65,
              let salt = Data(base64Encoded: envelope.salt),
              let nonceData = Data(base64Encoded: envelope.iv),
              let combined = Data(base64Encoded: envelope.ciphertext),
              combined.count > 16 else {
            return Either.left(UsaError("This mailbox message is not valid."))
        }
        do {
            let privateKey = try P256.KeyAgreement.PrivateKey(rawRepresentation: rawPrivate)
            let ephemeral = try P256.KeyAgreement.PublicKey(x963Representation: epkData)
            let shared = try privateKey.sharedSecretFromKeyAgreement(with: ephemeral)
            let key = shared.hkdfDerivedSymmetricKey(
                using: SHA256.self,
                salt: salt,
                sharedInfo: Data(contract.mailbox.hkdfInfo.utf8),
                outputByteCount: 32
            )
            let nonce = try AES.GCM.Nonce(data: nonceData)
            let box = try AES.GCM.SealedBox(
                nonce: nonce,
                ciphertext: combined.prefix(combined.count - 16),
                tag: combined.suffix(16)
            )
            let plain = try AES.GCM.open(box, using: key)
            guard let json = String(data: plain, encoding: .utf8) else {
                return Either.left(UsaError("This mailbox message is not valid."))
            }
            return Either.right(OpenMailboxPayload(payloadJSON: json, key: key))
        } catch {
            return Either.left(UsaError("Could not open this mailbox message. Only the mailbox owner can open it."))
        }
    }

}
