// Fallback payment provider when no real provider key is set. It never
// credits a wallet and never takes money: top-ups are refused until the relay
// has STRIPE_SECRET_KEY (card, Stripe) or CIRCLE_API_KEY (USDC), or until
// USA_PAYMENT_PROVIDER=demo is set explicitly for local play money.
const id = "unconfigured";
const label = "Card payments not set up on this server yet";
const refusal =
  "Real card payments are not set up on this server yet. Set STRIPE_SECRET_KEY (Stripe card) or CIRCLE_API_KEY (USDC) in .env, then restart the relay. For local play money only, set USA_PAYMENT_PROVIDER=demo.";

export function createUnconfiguredPaymentProvider() {
  const info = () => ({ provider: id, label, real: false, currency: "USD", topUpOptions: [] });
  return {
    id,
    label,
    real: false,
    currency: "USD",
    topUpOptions: [],
    info,
    async createTopUp() {
      return { ok: false, error: refusal };
    },
    async fetchPayment() {
      return { ok: false, error: "No payment provider is configured." };
    },
    verifyWebhook() {
      return { ok: false, error: "No payment provider is configured." };
    },
  };
}
