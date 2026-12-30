// Payment provider registry. The relay and wallet only talk to the small
// provider interface below, so changing providers needs no changes to routes,
// the wallet store, or the web/mobile UI.
//
// Provider interface (all async calls return { ok, error? } on failure):
//   id, label, real (boolean), currency, topUpOptions: [{ amountMicros, label }]
//   info() -> { provider, label, real, currency, topUpOptions }
//   createTopUp({ walletId, amountMicros, returnUrl })
//       -> { ok, paymentId, redirectUrl?, redirectPath?, immediate?, checkout? }
//   fetchPayment(paymentId)
//       -> { ok, status: "pending"|"paid"|"failed", walletId?, amountMicros? }
//   verifyWebhook(rawBody, headers)
//       -> { ok, status: "paid"|"ignored", paymentId, walletId, amountMicros }
//
// To add a provider: create server/payments/<name>.js with this shape, add it
// to PROVIDERS, and set USA_PAYMENT_PROVIDER=<name>. Without the variable the
// relay uses "circle" when CIRCLE_API_KEY is set, then "stripe" when
// STRIPE_SECRET_KEY is set. With no key it uses "unconfigured", which refuses
// top-ups and never credits a wallet. Demo play money needs an explicit
// USA_PAYMENT_PROVIDER=demo.
import { createCirclePaymentProvider } from "./circle.js";
import { createDemoPaymentProvider } from "./demo.js";
import { createStripePaymentProvider } from "./stripe.js";
import { createUnconfiguredPaymentProvider } from "./unconfigured.js";

const PROVIDERS = {
  demo: createDemoPaymentProvider,
  stripe: createStripePaymentProvider,
  circle: createCirclePaymentProvider,
  unconfigured: createUnconfiguredPaymentProvider,
};

export const PAYMENT_PROVIDERS = Object.keys(PROVIDERS);

export function resolvePaymentProviderName(explicit, env = process.env) {
  const wanted = String(explicit || env.USA_PAYMENT_PROVIDER || "").trim().toLowerCase();
  if (wanted) return wanted;
  if (env.CIRCLE_API_KEY) return "circle";
  return env.STRIPE_SECRET_KEY ? "stripe" : "unconfigured";
}

export function createPaymentProvider({ name, env = process.env, fetchImpl = globalThis.fetch, now } = {}) {
  const id = resolvePaymentProviderName(name, env);
  const factory = PROVIDERS[id];
  if (!factory) {
    throw new Error(`Unknown payment provider "${id}". Set USA_PAYMENT_PROVIDER to one of: ${PAYMENT_PROVIDERS.join(", ")}.`);
  }
  return factory({ env, fetchImpl, ...(now ? { now } : {}) });
}
