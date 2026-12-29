package com.foodienod.usamap.core

import arrow.core.Either
import arrow.core.raise.either
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.spec.ECGenParameterSpec
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/** Derived key plus the salt/iterations stored in the envelope. */
data class PreparedKey(val key: SecretKeySpec, val salt: ByteArray, val iterations: Int)

data class OpenPayload(val payloadJson: String, val key: SecretKeySpec)

data class EncryptedBytes(val iv: String, val bytes: ByteArray)

/** Device mailbox key: raw P-256 public key, PKCS#8 private key, renewal secret. */
data class MailboxIdentity(val privateKeyBase64: String, val publicKey: String, val renewToken: String)

data class PreparedMailboxSeal(val key: SecretKeySpec, val epk: String, val salt: String)

data class OpenMailboxPayload(val payloadJson: String, val key: SecretKeySpec)

/**
 * Client-side sealing: PBKDF2-SHA256 derives an AES-256-GCM key from the
 * passphrase; payload JSON and media bytes are encrypted on the device with
 * that key. The output format matches components/usa-map/web/zk.ts, so a post
 * sealed on Android opens in the browser and the reverse.
 */
object UsaZk {
    private const val KDF = "PBKDF2WithHmacSHA256"
    private const val CIPHER = "AES/GCM/NoPadding"
    private const val TAG_BITS = 128

    private fun encode(bytes: ByteArray): String = Base64.getEncoder().encodeToString(bytes)

    private fun decode(value: String): ByteArray = Base64.getDecoder().decode(value)

    private fun randomBytes(length: Int): ByteArray {
        val bytes = ByteArray(length)
        SecureRandom().nextBytes(bytes)
        return bytes
    }

    private fun deriveKey(
        passphrase: String,
        salt: ByteArray,
        iterations: Int,
        keyBits: Int,
    ): Either<UsaError, SecretKeySpec> {
        return try {
            val spec = PBEKeySpec(passphrase.toCharArray(), salt, iterations, keyBits)
            val factory = SecretKeyFactory.getInstance(KDF)
            val keyBytes = factory.generateSecret(spec).encoded
            Either.Right(SecretKeySpec(keyBytes, "AES"))
        } catch (error: Exception) {
            Either.Left(UsaError("Could not derive the sealing key: ${error.message}"))
        }
    }

    fun prepareKey(passphrase: String, contract: UsaContract): Either<UsaError, PreparedKey> = either {
        if (passphrase.length < 8) raise(UsaError("Use a passphrase of at least 8 characters."))
        val salt = randomBytes(contract.zk.saltBytes)
        when (val derived = deriveKey(passphrase, salt, contract.zk.iterations, contract.zk.keyBits)) {
            is Either.Left -> raise(derived.value)
            is Either.Right -> PreparedKey(derived.value, salt, contract.zk.iterations)
        }
    }

    fun sealPayloadWithKey(
        prepared: PreparedKey,
        payloadJson: String,
        contract: UsaContract,
    ): Either<UsaError, ZkEnvelope> = either {
        try {
            val iv = randomBytes(contract.zk.ivBytes)
            val cipher = Cipher.getInstance(CIPHER)
            cipher.init(Cipher.ENCRYPT_MODE, prepared.key, GCMParameterSpec(TAG_BITS, iv))
            val sealed = cipher.doFinal(payloadJson.toByteArray(Charsets.UTF_8))
            ZkEnvelope(
                v = contract.zk.envelopeVersion,
                kdf = contract.zk.kdf,
                iterations = prepared.iterations,
                salt = encode(prepared.salt),
                iv = encode(iv),
                ciphertext = encode(sealed),
            )
        } catch (error: Exception) {
            raise(UsaError("Could not seal the post: ${error.message}"))
        }
    }

    fun sealPayload(
        passphrase: String,
        payloadJson: String,
        contract: UsaContract,
    ): Either<UsaError, ZkEnvelope> = either {
        val prepared = when (val key = prepareKey(passphrase, contract)) {
            is Either.Left -> raise(key.value)
            is Either.Right -> key.value
        }
        when (val envelope = sealPayloadWithKey(prepared, payloadJson, contract)) {
            is Either.Left -> raise(envelope.value)
            is Either.Right -> envelope.value
        }
    }

    fun openPayload(
        passphrase: String,
        envelope: ZkEnvelope,
        contract: UsaContract,
    ): Either<UsaError, OpenPayload> = either {
        if (passphrase.length < 8) raise(UsaError("Use a passphrase of at least 8 characters."))
        val salt: ByteArray
        val iv: ByteArray
        val sealed: ByteArray
        try {
            salt = decode(envelope.salt)
            iv = decode(envelope.iv)
            sealed = decode(envelope.ciphertext)
        } catch (error: Exception) {
            raise(UsaError("This sealed post is damaged."))
        }
        val iterations = if (envelope.iterations >= 1000) envelope.iterations else contract.zk.iterations
        val key = when (val derived = deriveKey(passphrase, salt, iterations, contract.zk.keyBits)) {
            is Either.Left -> raise(derived.value)
            is Either.Right -> derived.value
        }
        try {
            val cipher = Cipher.getInstance(CIPHER)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
            val plain = cipher.doFinal(sealed)
            OpenPayload(String(plain, Charsets.UTF_8), key)
        } catch (error: Exception) {
            raise(UsaError("The passphrase did not open this post."))
        }
    }

    fun encryptBytes(key: SecretKeySpec, bytes: ByteArray, ivBytes: Int = 12): Either<UsaError, EncryptedBytes> = either {
        try {
            val iv = randomBytes(ivBytes)
            val cipher = Cipher.getInstance(CIPHER)
            cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
            EncryptedBytes(encode(iv), cipher.doFinal(bytes))
        } catch (error: Exception) {
            raise(UsaError("Could not encrypt the media: ${error.message}"))
        }
    }

    fun decryptBytes(key: SecretKeySpec, ivBase64: String, bytes: ByteArray): Either<UsaError, ByteArray> = either {
        try {
            val iv = decode(ivBase64)
            val cipher = Cipher.getInstance(CIPHER)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
            cipher.doFinal(bytes)
        } catch (error: Exception) {
            raise(UsaError("Could not decrypt the media."))
        }
    }

    // Personal mailbox encryption (P-070): ephemeral ECDH P-256 + HKDF-SHA256
    // + AES-256-GCM. The wire format matches components/usa-map/web/mailbox.ts.

    private val SPKI_PREFIX = byteArrayOf(
        0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2A, 0x86.toByte(), 0x48, 0xCE.toByte(), 0x3D,
        0x02, 0x01, 0x06, 0x08, 0x2A, 0x86.toByte(), 0x48, 0xCE.toByte(), 0x3D, 0x03,
        0x01, 0x07, 0x03, 0x42, 0x00,
    )

    private fun rawFromSpki(spki: ByteArray): ByteArray = spki.copyOfRange(spki.size - 65, spki.size)

    private fun spkiFromRaw(raw: ByteArray): ByteArray = SPKI_PREFIX + raw

    private fun agree(privateKey: PrivateKey, publicKey: PublicKey): ByteArray {
        val agreement = KeyAgreement.getInstance("ECDH")
        agreement.init(privateKey)
        agreement.doPhase(publicKey, true)
        return agreement.generateSecret()
    }

    private fun hkdf(shared: ByteArray, salt: ByteArray, info: String): SecretKeySpec {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(salt, "HmacSHA256"))
        val prk = mac.doFinal(shared)
        mac.init(SecretKeySpec(prk, "HmacSHA256"))
        mac.update(info.toByteArray(Charsets.UTF_8))
        mac.update(1.toByte())
        return SecretKeySpec(mac.doFinal(), "AES")
    }

    private fun importRawPublic(rawBase64: String): PublicKey =
        KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(spkiFromRaw(decode(rawBase64))))

    private fun newEphemeralPair(): java.security.KeyPair {
        val generator = KeyPairGenerator.getInstance("EC")
        generator.initialize(ECGenParameterSpec("secp256r1"))
        return generator.generateKeyPair()
    }

    /** New device identity for creating and opening personal mailboxes. */
    fun generateMailboxIdentity(): Either<UsaError, MailboxIdentity> = try {
        val pair = newEphemeralPair()
        Either.Right(
            MailboxIdentity(
                privateKeyBase64 = encode(pair.private.encoded),
                publicKey = encode(rawFromSpki(pair.public.encoded)),
                renewToken = encode(randomBytes(32)),
            ),
        )
    } catch (error: Exception) {
        Either.Left(UsaError("Could not create the mailbox key."))
    }

    /** Sender side: agree a key with the mailbox owner's public key. */
    fun prepareMailboxSeal(ownerKeyBase64: String, contract: UsaContract): Either<UsaError, PreparedMailboxSeal> = try {
        val ownerRaw = decode(ownerKeyBase64)
        require(ownerRaw.size == 65 && ownerRaw[0] == 4.toByte())
        val ownerPublic = importRawPublic(ownerKeyBase64)
        val ephemeral = newEphemeralPair()
        val shared = agree(ephemeral.private, ownerPublic)
        val salt = randomBytes(16)
        val key = hkdf(shared, salt, contract.mailbox.hkdfInfo)
        Either.Right(
            PreparedMailboxSeal(
                key = key,
                epk = encode(rawFromSpki(ephemeral.public.encoded)),
                salt = encode(salt),
            ),
        )
    } catch (error: Exception) {
        Either.Left(UsaError("The mailbox key is not valid."))
    }

    /** Encrypt the mailbox payload JSON to the owner's key. */
    fun sealMailboxPayload(prepared: PreparedMailboxSeal, payloadJson: String, contract: UsaContract): Either<UsaError, MailboxEnvelope> = try {
        val iv = randomBytes(contract.zk.ivBytes)
        val cipher = Cipher.getInstance(CIPHER)
        cipher.init(Cipher.ENCRYPT_MODE, prepared.key, GCMParameterSpec(TAG_BITS, iv))
        val ciphertext = cipher.doFinal(payloadJson.toByteArray(Charsets.UTF_8))
        Either.Right(
            MailboxEnvelope(
                v = contract.mailbox.envelopeVersion,
                alg = contract.mailbox.keyAlg,
                kdf = contract.mailbox.kdf,
                cipher = contract.mailbox.cipher,
                epk = prepared.epk,
                salt = prepared.salt,
                iv = encode(iv),
                ciphertext = encode(ciphertext),
            ),
        )
    } catch (error: Exception) {
        Either.Left(UsaError("Could not encrypt the mailbox message."))
    }

    /** Owner side: open an envelope with the device private key. */
    fun openMailboxEnvelope(identity: MailboxIdentity, envelope: MailboxEnvelope, contract: UsaContract): Either<UsaError, OpenMailboxPayload> = try {
        require(envelope.alg == contract.mailbox.keyAlg && envelope.kdf == contract.mailbox.kdf)
        val privateKey = KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(decode(identity.privateKeyBase64)))
        val ephemeralRaw = decode(envelope.epk)
        require(ephemeralRaw.size == 65 && ephemeralRaw[0] == 4.toByte())
        val ephemeralPublic = importRawPublic(envelope.epk)
        val shared = agree(privateKey, ephemeralPublic)
        val key = hkdf(shared, decode(envelope.salt), contract.mailbox.hkdfInfo)
        val cipher = Cipher.getInstance(CIPHER)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, decode(envelope.iv)))
        val plain = cipher.doFinal(decode(envelope.ciphertext))
        Either.Right(OpenMailboxPayload(String(plain, Charsets.UTF_8), key))
    } catch (error: Exception) {
        Either.Left(UsaError("Could not open this mailbox message. Only the mailbox owner can open it."))
    }

}
