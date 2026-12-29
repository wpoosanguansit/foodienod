// Circle USDC provider: fixed-amount USDC payins through Circle Managed
// Payments. Required env: CIRCLE_API_KEY (sandbox or live). Optional:
// CIRCLE_CHAIN (default BASE), CIRCLE_MERCHANT_WALLET_ID,
// CIRCLE_PURPOSE_OF_TRANSFER, CIRCLE_API_BASE. Circle assigns a one-time
// deposit address to a transient payment intent; the buyer sends USDC on the
// chosen chain, and the relay credits the wallet only after Circle reports
// the intent complete with enough paid.
import { createPublicKey, createVerify, randomUUID } from "node:crypto";
import { isTopUpAmount, parseTopUpOptions } from "./options.js";

const MAINNET_BASE = "https://api.circle.com";
const SANDBOX_BASE = "https://api-sandbox.circle.com";
const DEFAULT_CHAIN = "BASE";
const EXPIRY_SECONDS = 3600;
const MICROS_PER_USD = 1_000_000;
const PAID_STATUSES = new Set(["complete", "paid"]);
const FAILED_STATUSES = new Set(["failed", "expired", "cancelled", "refunded"]);

function usdFromMicros(micros) {
  return (Number(micros) / MICROS_PER_USD).toFixed(2);
}

function microsFromAmount(value) {
  const amount = value && typeof value === "object" ? Number(value.amount) : Number(value);
  return Number.isFinite(amount) ? Math.round(amount * MICROS_PER_USD) : 0;
}

function chainAddress(intent, fallbackChain) {
  const methods = Array.isArray(intent?.paymentMethods) ? intent.paymentMethods : [];
  const method = methods.find((item) => item?.type === "blockchain") ?? methods[0] ?? {};
  return {
    address: String(method.address || ""),
    chain: String(method.chain || fallbackChain || DEFAULT_CHAIN),
  };
}

export function createCirclePaymentProvider({ env = process.env, fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  const apiKey = String(env.CIRCLE_API_KEY || "").trim();
  const chain = String(env.CIRCLE_CHAIN || DEFAULT_CHAIN).trim().toUpperCase() || DEFAULT_CHAIN;
  const merchantWalletId = String(env.CIRCLE_MERCHANT_WALLET_ID || "").trim();
  const purposeOfTransfer = String(env.CIRCLE_PURPOSE_OF_TRANSFER || "").trim();
  const explicitBase = String(env.CIRCLE_API_BASE || "").trim().replace(/\/+$/, "");
  const apiBase = explicitBase || (apiKey.startsWith("TEST_API_KEY") ? SANDBOX_BASE : MAINNET_BASE);
  const topUpOptions = parseTopUpOptions(env);
  const id = "circle";
  const label = "Circle USDC";
  const info = () => ({ provider: id, label, real: true, currency: "USD", network: chain, topUpOptions });

  async function circleFetch(path, init) {
    if (!apiKey) return { ok: false, error: "Circle is not configured. Set CIRCLE_API_KEY on the relay.", status: 0 };
    if (typeof fetchImpl !== "function") return { ok: false, error: "No fetch available for Circle.", status: 0 };
    let response;
    try {
      response = await fetchImpl(`${apiBase}${path}`, init);
    } catch {
      return { ok: false, error: "Could not reach Circle. Check your network and try again.", status: 0 };
    }
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    if (!response.ok) {
      const detail = body?.message ? `: ${body.message}` : body?.errors?.[0]?.message ? `: ${body.errors[0].message}` : "";
      return { ok: false, error: `Circle returned ${response.status}${detail}`, status: response.status };
    }
    return { ok: true, body };
  }

  function headers(extra = {}) {
    return {
      Authorization: `Bearer ${apiKey}`,
      "X-Request-Id": randomUUID(),
      ...extra,
    };
  }

  const publicKeyCache = new Map();

  async function getPublicKey(keyId) {
    const cached = publicKeyCache.get(keyId);
    if (cached) return cached;
    const paths = [
      `/v2/notifications/publicKey/${encodeURIComponent(keyId)}`,
      `/v2/cpn/notifications/publicKey/${encodeURIComponent(keyId)}`,
    ];
    for (const path of paths) {
      const result = await circleFetch(path, { method: "GET", headers: headers() });
      const data = result.ok ? result.body?.data : null;
      if (!data?.publicKey) continue;
      try {
        const key = createPublicKey({
          key: Buffer.from(String(data.publicKey), "base64"),
          format: "der",
          type: "spki",
        });
        publicKeyCache.set(keyId, key);
        return key;
      } catch {
        return null;
      }
    }
    return null;
  }

  function parseIntent(intent, fallbackChain) {
    const method = chainAddress(intent, fallbackChain);
    const requiredMicros = microsFromAmount(intent?.amount);
    const paidMicros = microsFromAmount(intent?.amountPaid);
    const rawStatus = String(intent?.status || "");
    let status = "pending";
    if (PAID_STATUSES.has(rawStatus)) {
      status = requiredMicros === 0 || paidMicros + 0.5 >= requiredMicros ? "paid" : "failed";
    } else if (FAILED_STATUSES.has(rawStatus)) {
      status = "failed";
    }
    return {
      status,
      rawStatus,
      requiredMicros,
      paidMicros,
      address: method.address,
      chain: method.chain,
      expiresOn: String(intent?.expiresOn || ""),
    };
  }

  function notificationAmount(value) {
    return microsFromAmount(value);
  }

  return {
    id,
    label,
    real: true,
    currency: "USD",
    topUpOptions,
    info,

    /**
     * Create a one-time Circle payment intent with a fixed USDC amount.
     * Returns { ok, paymentId, redirectPath, immediate, checkout }.
     */
    async createTopUp({ amountMicros }) {
      if (!isTopUpAmount(topUpOptions, amountMicros)) {
        return { ok: false, error: "Choose a top-up amount from the list." };
      }
      const expiresOn = new Date(now() + EXPIRY_SECONDS * 1000).toISOString();
      const payload = {
        idempotencyKey: randomUUID(),
        type: "transient",
        amount: { amount: usdFromMicros(amountMicros), currency: "USD" },
        settlementCurrency: "USD",
        paymentMethods: [{ type: "blockchain", chain }],
        expiresOn,
      };
      if (merchantWalletId) payload.merchantWalletId = merchantWalletId;
      if (purposeOfTransfer) payload.purposeOfTransfer = purposeOfTransfer;
      const result = await circleFetch("/v1/paymentIntents", {
        method: "POST",
        headers: headers({ "Content-Type": "application/json" }),
        body: JSON.stringify(payload),
      });
      if (!result.ok) return { ok: false, error: result.error };
      const intent = result.body?.data;
      if (!intent?.id) return { ok: false, error: "Circle did not return a payment intent." };
      const method = chainAddress(intent, chain);
      return {
        ok: true,
        paymentId: String(intent.id),
        redirectPath: `/pay/circle/${encodeURIComponent(String(intent.id))}`,
        immediate: false,
        checkout: {
          address: method.address,
          chain: method.chain,
          expiresOn: String(intent.expiresOn || expiresOn),
        },
      };
    },

    /** Look up a Circle payment intent and report if it is paid. */
    async fetchPayment(paymentId) {
      const result = await circleFetch(`/v1/paymentIntents/${encodeURIComponent(String(paymentId || ""))}`, {
        method: "GET",
        headers: headers(),
      });
      if (!result.ok) return { ok: false, error: result.error };
      const intent = result.body?.data;
      if (!intent) return { ok: false, error: "Circle did not return the payment intent." };
      const parsed = parseIntent(intent, chain);
      return {
        ok: true,
        status: parsed.status,
        walletId: "",
        // Credit the pack amount (the intent amount), never an accidental overpayment.
        amountMicros: parsed.status === "paid" ? parsed.requiredMicros || parsed.paidMicros : parsed.paidMicros,
        requiredMicros: parsed.requiredMicros,
        paidMicros: parsed.paidMicros,
        address: parsed.address,
        chain: parsed.chain,
        expiresOn: parsed.expiresOn,
      };
    },

    /**
     * Verify a Circle webhook (v2 ECDSA_SHA_256 or signed v1 notification)
     * against the raw body, then report whether it confirms a paid top-up.
     */
    async verifyWebhook(rawBody, headers = {}) {
      const lower = {};
      for (const [key, value] of Object.entries(headers || {})) lower[String(key).toLowerCase()] = value;
      const signature = String(lower["x-circle-signature"] || "").trim();
      const keyId = String(lower["x-circle-key-id"] || "").trim();
      if (!signature || !keyId) return { ok: false, error: "Missing Circle webhook signature headers." };
      const publicKey = await getPublicKey(keyId);
      if (!publicKey) return { ok: false, error: "Could not load the Circle webhook public key." };
      const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ""), "utf8");
      let matches = false;
      try {
        const verifier = createVerify("SHA256");
        verifier.update(body);
        matches = verifier.verify(publicKey, signature, "base64");
      } catch {
        matches = false;
      }
      if (!matches) return { ok: false, error: "Circle webhook signature does not match." };
      let event;
      try {
        event = JSON.parse(body.toString("utf8"));
      } catch {
        return { ok: false, error: "Circle webhook body is not JSON." };
      }
      const type = String(event?.notificationType || "");
      const envelope = event?.notification && typeof event.notification === "object" ? event.notification : event;
      const eventId = String(event?.notificationId || event?.id || "");
      const ignored = { ok: true, status: "ignored", paymentId: "", walletId: "", amountMicros: 0, eventId };

      if (type === "mint.paymentIntents" || type === "paymentIntents") {
        const intent = envelope?.paymentIntent && typeof envelope.paymentIntent === "object" ? envelope.paymentIntent : envelope;
        const paymentId = String(intent?.id || "");
        const status = String(intent?.status || "");
        const paidMicros = notificationAmount(intent?.amountPaid);
        const requiredMicros = notificationAmount(intent?.amount);
        if (!paymentId || !PAID_STATUSES.has(status)) return ignored;
        if (requiredMicros > 0 && paidMicros + 0.5 < requiredMicros) return ignored;
        return {
          ok: true,
          status: "paid",
          paymentId,
          walletId: "",
          amountMicros: requiredMicros || paidMicros,
          eventId,
        };
      }
      if (type === "mint.payments" || type === "payments") {
        const payment = envelope?.payment && typeof envelope.payment === "object" ? envelope.payment : envelope;
        const paymentId = String(payment?.paymentIntentId || "");
        if (!paymentId || String(payment?.status || "") !== "paid") return ignored;
        return {
          ok: true,
          status: "paid",
          paymentId,
          walletId: "",
          amountMicros: notificationAmount(payment?.amount),
          eventId,
        };
      }
      return ignored;
    },
  };
}
