package com.foodienod.usamap.core

import arrow.core.Either
import arrow.core.raise.either
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/** Derived key plus the salt/iterations stored in the envelope. */
data class PreparedKey(val key: SecretKeySpec, val salt: ByteArray, val iterations: Int)

data class OpenPayload(val payloadJson: String, val key: SecretKeySpec)

data class EncryptedBytes(val iv: String, val bytes: ByteArray)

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
}
