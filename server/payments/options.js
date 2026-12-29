// Top-up packs shared by every payment provider. A pack is the amount of
// wallet credit a user buys in one payment. Micro-payments ($0.001 per
// mailbox period) are then spent from the wallet balance.
// Override the packs with USA_TOPUP_PACKS_USD="5,10,25".
const DEFAULT_PACKS_USD = [5, 10, 25];
// Real card processors (including Stripe) charge a minimum of $0.50 USD.
const MIN_PACK_CENTS = 50;

/** Turn USA_TOPUP_PACKS_USD into sorted { amountMicros, label } options. */
export function parseTopUpOptions(env = process.env) {
  const raw = String(env.USA_TOPUP_PACKS_USD ?? "").trim();
  const inputs = raw ? raw.split(",") : DEFAULT_PACKS_USD.map(String);
  const cents = inputs
    .map((part) => Number(part.trim()))
    .filter((dollars) => Number.isFinite(dollars) && dollars > 0)
    .map((dollars) => Math.round(dollars * 100))
    .filter((value) => value >= MIN_PACK_CENTS);
  const unique = [...new Set(cents)].sort((a, b) => a - b);
  return unique.map((value) => ({ amountMicros: value * 10000, label: `$${(value / 100).toFixed(2)}` }));
}

export function isTopUpAmount(options, amountMicros) {
  return options.some((option) => option.amountMicros === Number(amountMicros));
}

export function centsFromMicros(micros) {
  return Math.round(Number(micros) / 10000);
}
