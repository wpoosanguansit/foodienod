// Zero-knowledge post sealing for the browser: PBKDF2-SHA256 derives an
// AES-256-GCM key from the passphrase; the payload JSON and the media bytes
// are encrypted on the device before upload. The relay stores ciphertext only.
import { Effect } from "effect";
import { contract, type PostKind, type ZkEnvelope } from "./rules.ts";

export interface PlainMedia {
  id: string;
  mime: string;
  size: number;
  encrypted: boolean;
  iv?: string;
}

export interface PlainPayload {
  kind: PostKind;
  text: string;
  media?: PlainMedia;
}

export interface SealedResult {
  envelope: ZkEnvelope;
  key: CryptoKey;
  salt: Uint8Array;
  iterations: number;
}

export interface OpenResult {
  payload: PlainPayload;
  key: CryptoKey;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function subtle(): SubtleCrypto {
  const value = globalThis.crypto?.subtle;
  if (!value) throw new Error("WebCrypto is not available in this browser.");
  return value;
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number = contract.zk.iterations,
): Promise<CryptoKey> {
  if (!passphrase || passphrase.length < 8) throw new Error("Use a passphrase of at least 8 characters.");
  const base = await subtle().importKey("raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    base,
    { name: "AES-GCM", length: contract.zk.keyBits },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptBytes(key: CryptoKey, bytes: Uint8Array): Promise<{ iv: string; bytes: Uint8Array }> {
  const iv = randomBytes(contract.zk.ivBytes);
  const encrypted = await subtle().encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, bytes as BufferSource);
  return { iv: bytesToBase64(iv), bytes: new Uint8Array(encrypted) };
}

export async function decryptBytes(key: CryptoKey, ivBase64: string, bytes: Uint8Array): Promise<Uint8Array> {
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: base64ToBytes(ivBase64) as BufferSource },
    key,
    bytes as BufferSource,
  );
  return new Uint8Array(plain);
}

export interface PreparedKey {
  key: CryptoKey;
  salt: Uint8Array;
  iterations: number;
}

/** Derive a key once so a sealed post and its media can share the same key. */
export async function prepareKey(
  passphrase: string,
  iterations: number = contract.zk.iterations,
): Promise<PreparedKey> {
  const salt = randomBytes(contract.zk.saltBytes);
  const key = await deriveKey(passphrase, salt, iterations);
  return { key, salt, iterations };
}

/** Seal a payload with an already derived key and salt. */
export async function sealWithPreparedKey(prepared: PreparedKey, payload: PlainPayload): Promise<ZkEnvelope> {
  const iv = randomBytes(contract.zk.ivBytes);
  const ciphertext = await subtle().encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    prepared.key,
    encoder.encode(JSON.stringify(payload)) as BufferSource,
  );
  return {
    v: contract.zk.envelopeVersion,
    kind: "zk",
    kdf: contract.zk.kdf,
    iterations: prepared.iterations,
    salt: bytesToBase64(prepared.salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function sealPayloadPromise(
  passphrase: string,
  payload: PlainPayload,
  iterations: number = contract.zk.iterations,
): Promise<SealedResult> {
  const prepared = await prepareKey(passphrase, iterations);
  const envelope = await sealWithPreparedKey(prepared, payload);
  return { envelope, key: prepared.key, salt: prepared.salt, iterations: prepared.iterations } as SealedResult;
}

export async function openPayloadPromise(passphrase: string, envelope: ZkEnvelope): Promise<OpenResult> {
  if (!envelope || envelope.kind !== "zk") throw new Error("This post is not sealed.");
  const salt = base64ToBytes(envelope.salt);
  const key = await deriveKey(passphrase, salt, envelope.iterations);
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: base64ToBytes(envelope.iv) as BufferSource },
    key,
    base64ToBytes(envelope.ciphertext) as BufferSource,
  );
  const payload = JSON.parse(decoder.decode(plain)) as PlainPayload;
  return { payload, key };
}

/** Effect wrapper so UI code can run sealing as an Effect. */
export const sealPost = (passphrase: string, payload: PlainPayload, iterations?: number) =>
  Effect.tryPromise({
    try: () => sealPayloadPromise(passphrase, payload, iterations),
    catch: (error) => new Error(error instanceof Error ? error.message : String(error)),
  });

/** Effect wrapper so UI code can run opening as an Effect. */
export const openPost = (passphrase: string, envelope: ZkEnvelope) =>
  Effect.tryPromise({
    try: () => openPayloadPromise(passphrase, envelope),
    catch: (error) => new Error(error instanceof Error ? error.message : String(error)),
  });
