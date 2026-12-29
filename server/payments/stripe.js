// Stripe payment provider: card payments through Stripe Checkout.
// Required env: STRIPE_SECRET_KEY (sk_test_... or sk_live_...) and
// STRIPE_WEBHOOK_SECRET (whsec_...) for the webhook endpoint
// /api/usa/payments/webhook. Optional: STRIPE_API_BASE for tests.
// No Stripe package is needed: this uses the REST API with fetch and checks
// webhook signatures with node:crypto.
import { createHmac, timingSafeEqual } from "node:crypto";
import { centsFromMicros, isTopUpAmount, parseTopUpOptions } from "./options.js";

const DEFAULT_API_BASE = "https://api.stripe.com";
const WEBHOOK_TOLERANCE_SECONDS = 300;

export function createStripePaymentProvider({ env = process.env, fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  const secretKey = String(env.STRIPE_SECRET_KEY || "").trim();
  const webhookSecret = String(env.STRIPE_WEBHOOK_SECRET || "").trim();
  const apiBase = String(env.STRIPE_API_BASE || DEFAULT_API_BASE).trim().replace(/\/+$/, "");
  const topUpOptions = parseTopUpOptions(env);
  const id = "stripe";
  const label = "Stripe";
  const info = () => ({ provider: id, label, real: true, currency: "USD", topUpOptions });

  async function stripeFetch(path, init) {
    if (!secretKey) return { ok: false, error: "Stripe is not configured. Set STRIPE_SECRET_KEY on the relay.", status: 0 };
    if (typeof fetchImpl !== "function") return { ok: false, error: "No fetch available for Stripe.", status: 0 };
    let response;
    try {
      response = await fetchImpl(`${apiBase}${path}`, init);
    } catch {
      return { ok: false, error: "Could not reach Stripe. Check your network and try again.", status: 0 };
    }
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    if (!response.ok) {
      const detail = body?.error?.message ? `: ${body.error.message}` : "";
      return { ok: false, error: `Stripe returned ${response.status}${detail}`, status: response.status };
    }
    return { ok: true, body };
  }

  return {
    id,
    label,
    real: true,
    currency: "USD",
    topUpOptions,
    info,

    /**
     * Create a hosted Checkout Session for one top-up pack.
     * Returns { ok, paymentId, redirectUrl } where paymentId is the session id.
     */
    async createTopUp({ walletId, amountMicros, returnUrl }) {
      if (!isTopUpAmount(topUpOptions, amountMicros)) {
        return { ok: false, error: "Choose a top-up amount from the list." };
      }
      const option = topUpOptions.find((item) => item.amountMicros === Number(amountMicros));
      const base = String(returnUrl || "").trim() || "http://127.0.0.1:4173/";
      const joiner = base.includes("?") ? "&" : "?";
      const form = new URLSearchParams();
      form.set("mode", "payment");
      form.set("success_url", `${base}${joiner}usa_paid={CHECKOUT_SESSION_ID}`);
      form.set("cancel_url", base);
      form.set("client_reference_id", String(walletId));
      form.set("metadata[walletId]", String(walletId));
      form.set("metadata[amountMicros]", String(amountMicros));
      form.set("line_items[0][quantity]", "1");
      form.set("line_items[0][price_data][currency]", "usd");
      form.set("line_items[0][price_data][unit_amount]", String(centsFromMicros(amountMicros)));
      form.set("line_items[0][price_data][product_data][name]", `Foodienod mailbox credit ${option?.label ?? ""}`);
      const result = await stripeFetch("/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": `topup-${walletId}-${amountMicros}-${Math.floor(now() / 1000)}`,
        },
        body: form.toString(),
      });
      if (!result.ok) return { ok: false, error: result.error };
      const session = result.body;
      if (!session?.id || !session?.url) {
        return { ok: false, error: "Stripe did not return a checkout URL." };
      }
      return { ok: true, paymentId: String(session.id), redirectUrl: String(session.url), immediate: false };
    },

    /** Look up a Checkout Session and report if it is paid. */
    async fetchPayment(paymentId) {
      const result = await stripeFetch(`/v1/checkout/sessions/${encodeURIComponent(String(paymentId || ""))}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${secretKey}` },
      });
      if (!result.ok) return { ok: false, error: result.error };
      const session = result.body ?? {};
      const status = session.payment_status === "paid" ? "paid" : session.status === "expired" ? "failed" : "pending";
      return {
        ok: true,
        status,
        walletId: String(session.metadata?.walletId ?? ""),
        amountMicros: Number(session.metadata?.amountMicros) || 0,
      };
    },

    /**
     * Verify a Stripe webhook call against the raw body and the Stripe-Signature
     * header. Returns { ok, status: "paid"|"ignored", paymentId, walletId, amountMicros }.
     */
    verifyWebhook(rawBody, headers = {}) {
      if (!webhookSecret) return { ok: false, error: "Stripe webhooks are not configured. Set STRIPE_WEBHOOK_SECRET." };
      const header = String(headers["stripe-signature"] || "");
      const signatures = [];
      let timestamp = "";
      for (const piece of header.split(",")) {
        const index = piece.indexOf("=");
        if (index < 0) continue;
        const key = piece.slice(0, index).trim();
        const value = piece.slice(index + 1).trim();
        if (key === "t") timestamp = value;
        else if (key === "v1") signatures.push(value);
      }
      if (!timestamp || signatures.length === 0) return { ok: false, error: "Missing Stripe-Signature header." };
      const seconds = Number(timestamp);
      if (!Number.isFinite(seconds) || Math.abs(now() / 1000 - seconds) > WEBHOOK_TOLERANCE_SECONDS) {
        return { ok: false, error: "Stripe webhook timestamp is outside the tolerance." };
      }
      const body = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : String(rawBody ?? "");
      const expected = createHmac("sha256", webhookSecret).update(`${timestamp}.${body}`).digest("hex");
      const expectedBytes = Buffer.from(expected, "utf8");
      const matches = signatures.some((signature) => {
        const candidate = Buffer.from(signature, "utf8");
        return candidate.length === expectedBytes.length && timingSafeEqual(candidate, expectedBytes);
      });
      if (!matches) return { ok: false, error: "Stripe webhook signature does not match." };
      let event;
      try {
        event = JSON.parse(body);
      } catch {
        return { ok: false, error: "Stripe webhook body is not JSON." };
      }
      if (event?.type !== "checkout.session.completed" && event?.type !== "checkout.session.async_payment_succeeded") {
        return { ok: true, status: "ignored", paymentId: "", walletId: "", amountMicros: 0 };
      }
      const session = event?.data?.object ?? {};
      if (session.payment_status !== "paid") {
        return { ok: true, status: "ignored", paymentId: String(session.id || ""), walletId: "", amountMicros: 0 };
      }
      return {
        ok: true,
        status: "paid",
        paymentId: String(session.id || ""),
        walletId: String(session.metadata?.walletId ?? ""),
        amountMicros: Number(session.metadata?.amountMicros) || 0,
        eventId: String(event.id || ""),
      };
    },
  };
}
