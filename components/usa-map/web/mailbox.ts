// Personal mailbox encryption for the browser. A sender seals a message (and
// an optional image or video) to the mailbox owner's P-256 public key with
// ephemeral ECDH + HKDF-SHA256 + AES-256-GCM. The relay stores only the
// envelope and encrypted media; only the owner's private key opens it.
import { contract, type MailboxEnvelope, type PostKind } from "./rules.ts";
import { base64ToBytes, bytesToBase64, decryptBytes, encryptBytes } from "./zk.ts";

export interface MailboxIdentity {
  /** Private ECDH P-256 key as JWK; stays on the device. */
  privateJwk: JsonWebKey;
  /** Raw uncompressed public key (65 bytes) in base64; shared with the relay. */
  publicKey: string;
  /** Secret shown once to the relay as a hash; needed to renew the mailbox. */
  renewToken: string;
}

export interface MailboxPlainMedia {
  id: string;
  mime: string;
  size: number;
  iv?: string;
}

export interface MailboxPlainPayload {
  kind: PostKind;
  text: string;
  media?: MailboxPlainMedia;
}

export interface PreparedMailboxSeal {
  key: CryptoKey;
  epk: string;
  salt: string;
}

export interface OpenedMailboxMessage {
  payload: MailboxPlainPayload;
  key: CryptoKey;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const subtle = (): SubtleCrypto => {
  const value = globalThis.crypto?.subtle;
  if (!value) throw new Error("WebCrypto is not available in this browser.");
  return value;
};
const randomBytes = (length: number): Uint8Array => {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
};

/** New device identity: one ECDH key pair and one renewal secret. */
export async function createMailboxIdentity(): Promise<MailboxIdentity> {
  const pair = (await subtle().generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const publicRaw = new Uint8Array(await subtle().exportKey("raw", pair.publicKey));
  const privateJwk = await subtle().exportKey("jwk", pair.privateKey);
  return {
    privateJwk,
    publicKey: bytesToBase64(publicRaw),
    renewToken: bytesToBase64(randomBytes(32)),
  };
}

async function deriveMailboxKey(shared: Uint8Array, salt: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", shared as BufferSource, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: salt as BufferSource,
      info: encoder.encode(contract.mailbox.hkdfInfo) as BufferSource,
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    usages,
  );
}

async function importOwnerKey(ownerKeyBase64: string): Promise<CryptoKey> {
  return subtle().importKey(
    "raw",
    base64ToBytes(ownerKeyBase64) as BufferSource,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
}

/**
 * Start sealing a mailbox message: make an ephemeral key, agree a shared
 * secret with the owner's public key, and derive the AES-256-GCM key.
 */
export async function prepareMailboxKey(ownerKeyBase64: string): Promise<PreparedMailboxSeal> {
  const ownerKey = await importOwnerKey(ownerKeyBase64);
  const ephemeral = (await subtle().generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const shared = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: ownerKey }, ephemeral.privateKey, 256));
  const salt = randomBytes(16);
  const key = await deriveMailboxKey(shared, salt, ["encrypt", "decrypt"]);
  const epk = bytesToBase64(new Uint8Array(await subtle().exportKey("raw", ephemeral.publicKey)));
  return { key, epk, salt: bytesToBase64(salt) };
}

/** Encrypt the payload to the owner. Only the envelope is sent to the relay. */
export async function sealMailboxPayload(
  prepared: PreparedMailboxSeal,
  payload: MailboxPlainPayload,
): Promise<MailboxEnvelope> {
  const iv = randomBytes(contract.zk.ivBytes);
  const ciphertext = await subtle().encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    prepared.key,
    encoder.encode(JSON.stringify(payload)) as BufferSource,
  );
  return {
    v: contract.mailbox.envelopeVersion,
    alg: contract.mailbox.keyAlg,
    kdf: contract.mailbox.kdf,
    cipher: contract.mailbox.cipher,
    epk: prepared.epk,
    salt: prepared.salt,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

/** Owner-side open. Fails for any key except the mailbox owner's private key. */
export async function openMailboxEnvelope(
  identity: MailboxIdentity,
  envelope: MailboxEnvelope,
): Promise<OpenedMailboxMessage> {
  if (!envelope || envelope.alg !== contract.mailbox.keyAlg) throw new Error("This mailbox message is not valid.");
  const privateKey = await subtle().importKey(
    "jwk",
    identity.privateJwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
  const ephemeralKey = await importOwnerKey(envelope.epk);
  const shared = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: ephemeralKey }, privateKey, 256));
  const salt = base64ToBytes(envelope.salt);
  const key = await deriveMailboxKey(shared, salt, ["decrypt"]);
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: base64ToBytes(envelope.iv) as BufferSource },
    key,
    base64ToBytes(envelope.ciphertext) as BufferSource,
  );
  return { payload: JSON.parse(decoder.decode(plain)) as MailboxPlainPayload, key };
}

/** Encrypt image or video bytes with the mailbox key before upload. */
export async function encryptMailboxMedia(
  key: CryptoKey,
  bytes: Uint8Array,
): Promise<{ iv: string; bytes: Uint8Array }> {
  return encryptBytes(key, bytes);
}

/** Owner-side decrypt of an image or video downloaded from the relay. */
export async function decryptMailboxMedia(key: CryptoKey, ivBase64: string, bytes: Uint8Array): Promise<Uint8Array> {
  return decryptBytes(key, ivBase64, bytes);
}
