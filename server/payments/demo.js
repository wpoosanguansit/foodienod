// Demo payment provider: credits the wallet at once and takes no money.
// Use it only for local development, tests, and offline demos. Real charges
// need a real provider (stripe.js). The root documentation states this.
import { randomBytes } from "node:crypto";
import { isTopUpAmount, parseTopUpOptions } from "./options.js";

export function createDemoPaymentProvider({ env = process.env } = {}) {
  const topUpOptions = parseTopUpOptions(env);
  const id = "demo";
  const label = "Demo mode — no real charge";
  const info = () => ({ provider: id, label, real: false, currency: "USD", topUpOptions });
  return {
    id,
    label,
    real: false,
    currency: "USD",
    topUpOptions,
    info,
    async createTopUp({ amountMicros }) {
      if (!isTopUpAmount(topUpOptions, amountMicros)) {
        return { ok: false, error: "Choose a top-up amount from the list." };
      }
      return {
        ok: true,
        paymentId: `demo-${randomBytes(12).toString("hex")}`,
        redirectUrl: "",
        immediate: true,
      };
    },
    async fetchPayment() {
      return { ok: false, error: "Demo top-ups credit at once." };
    },
    verifyWebhook() {
      return { ok: false, error: "The demo payment provider does not use webhooks." };
    },
  };
}
