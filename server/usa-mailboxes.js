// Relay store for personal mailboxes on USA map boards. A mailbox belongs to
// one board (map tile) and one owner public key. Creation and renewal cost a
// micro-payment from a wallet; every wallet starts at 0 and is credited only by
// a payment provider top-up (server/payments). Mailbox names are unique on a
// board (case-insensitive).
// Messages are encrypted envelopes sent by people within 150 m of the board
// center. The relay never sees plaintext.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  contract,
  cleanMailboxEnvelope,
  cleanMailboxMessage,
  isValidBoardId,
  isValidOwnerKey,
  mailboxActive,
  renewedExpiry,
  validMailboxName,
  mailboxNameTaken,
  formatMicros,
} from "../components/usa-map/web/rules.ts";

const hashToken = (token) => createHash("sha256").update(String(token ?? "")).digest("hex");
const randomId = (prefix) => `${prefix}-${randomBytes(12).toString("hex")}`;

export function createMailboxStore({
  dir,
  now = () => Date.now(),
  trialMicros = contract.mailbox.trialMicros,
  funding = null,
}) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "mailboxes.json");
  let data = { mailboxes: [], messages: [], wallets: {}, payments: {} };
  try {
    const loaded = JSON.parse(readFileSync(file, "utf8"));
    data = {
      mailboxes: Array.isArray(loaded.mailboxes) ? loaded.mailboxes : [],
      messages: Array.isArray(loaded.messages) ? loaded.messages : [],
      wallets: loaded.wallets && typeof loaded.wallets === "object" ? loaded.wallets : {},
      payments: loaded.payments && typeof loaded.payments === "object" ? loaded.payments : {},
    };
  } catch {
    // First run: start empty.
  }
  const cfg = contract.mailbox;
  const persist = () => writeFileSync(file, JSON.stringify(data));

  const messagesFor = (mailboxId) =>
    data.messages.filter((message) => message.mailboxId === mailboxId).sort((a, b) => b.createdAt - a.createdAt);

  const view = (mailbox) => ({
    id: mailbox.id,
    boardId: mailbox.boardId,
    name: mailbox.name,
    ownerKey: mailbox.ownerKey,
    createdAt: mailbox.createdAt,
    expiresAt: mailbox.expiresAt,
    active: mailboxActive(mailbox, now()),
    messageCount: messagesFor(mailbox.id).length,
  });

  const publicWallet = (wallet) => ({
    walletId: wallet.walletId,
    balanceMicros: wallet.balanceMicros,
    currency: wallet.currency,
    trialMicros,
    priceMicros: cfg.priceMicros,
    periodDays: cfg.periodDays,
    ...(funding ? { funding } : {}),
  });

  const error = (message) => ({ ok: false, error: message });

  /** Wallet with the configured opening credit (0 with a real provider). */
  const getOrCreateWallet = (walletId = "") => {
    const existing = data.wallets[String(walletId || "")];
    if (existing) return { ok: true, wallet: publicWallet(existing) };
    const id = `w-${randomUUID().replace(/-/g, "").slice(0, 20)}`;
    data.wallets[id] = {
      walletId: id,
      balanceMicros: trialMicros,
      currency: cfg.currency,
      createdAt: now(),
    };
    persist();
    return { ok: true, wallet: publicWallet(data.wallets[id]) };
  };

  const charge = (walletId, amount) => {
    const wallet = data.wallets[String(walletId || "")];
    if (!wallet) return { ok: false, error: "Your wallet was not found. Reload the mailboxes tab to get one." };
    if (wallet.balanceMicros < amount) {
      return {
        ok: false,
        error: `Not enough wallet balance. A mailbox costs ${formatMicros(amount, cfg.currency)} for ${cfg.periodDays} days. Press an Add button to add funds, then try again.`,
      };
    }
    wallet.balanceMicros -= amount;
    return { ok: true, wallet };
  };

  /** Record a provider payment before it is paid, so the webhook/sync can credit it. */
  const recordPayment = ({ paymentId, walletId, amountMicros, provider, checkout }) => {
    const id = String(paymentId || "");
    const amount = Math.round(Number(amountMicros));
    if (!id || !data.wallets[String(walletId || "")] || !Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: "The top-up payment is not valid." };
    }
    if (data.payments[id]) return { ok: true, payment: data.payments[id], duplicate: true };
    const details = checkout && typeof checkout === "object" ? checkout : {};
    data.payments[id] = {
      paymentId: id,
      walletId: String(walletId),
      amountMicros: amount,
      provider: String(provider || ""),
      status: "pending",
      address: String(details.address || "").slice(0, 200),
      chain: String(details.chain || "").slice(0, 40),
      expiresOn: String(details.expiresOn || "").slice(0, 60),
      createdAt: now(),
      paidAt: null,
    };
    persist();
    return { ok: true, payment: data.payments[id] };
  };

  const getPayment = (paymentId) => data.payments[String(paymentId || "")] ?? null;

  /** Credit a recorded payment to its wallet exactly once. */
  const creditPayment = (paymentId) => {
    const payment = getPayment(paymentId);
    if (!payment) return { ok: false, error: "Unknown payment." };
    const wallet = data.wallets[payment.walletId];
    if (!wallet) return { ok: false, error: "The wallet for this payment was not found." };
    if (payment.status === "paid") return { ok: true, duplicate: true, wallet: publicWallet(wallet), payment };
    wallet.balanceMicros += payment.amountMicros;
    payment.status = "paid";
    payment.paidAt = now();
    persist();
    return { ok: true, duplicate: false, wallet: publicWallet(wallet), payment };
  };

  const markPaymentFailed = (paymentId) => {
    const payment = getPayment(paymentId);
    if (!payment || payment.status !== "pending") return { ok: false, error: "No pending payment was found." };
    payment.status = "failed";
    persist();
    return { ok: true, payment };
  };

  const pendingPayments = (walletId) =>
    Object.values(data.payments).filter((payment) => payment.walletId === String(walletId || "") && payment.status === "pending");

  return {
    now,
    getOrCreateWallet,
    recordPayment,
    getPayment,
    creditPayment,
    markPaymentFailed,
    pendingPayments,

    listBoard(boardId) {
      if (!isValidBoardId(boardId)) return [];
      return data.mailboxes
        .filter((mailbox) => mailbox.boardId === boardId)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(view);
    },

    get(id) {
      return data.mailboxes.find((mailbox) => mailbox.id === id) ?? null;
    },

    getView(id) {
      const mailbox = data.mailboxes.find((item) => item.id === id);
      return mailbox ? view(mailbox) : null;
    },

    listMessages(mailboxId) {
      return messagesFor(mailboxId);
    },

    create({ boardId, name, ownerKey, renewToken, walletId }) {
      if (!isValidBoardId(boardId)) return error("This map tile is not valid.");
      const cleanName = validMailboxName(name);
      if (!cleanName) return error(`Use a mailbox name of 1 to ${cfg.maxNameLength} characters.`);
      if (!isValidOwnerKey(ownerKey)) return error("The mailbox key is not valid.");
      if (typeof renewToken !== "string" || renewToken.length < 16) return error("The renewal secret is too short.");
      if (data.mailboxes.some((mailbox) => mailbox.boardId === boardId && mailboxNameTaken([mailbox], cleanName))) {
        return error(`This tile already has a mailbox named “${cleanName}”. Choose another name.`);
      }
      if (data.mailboxes.filter((mailbox) => mailbox.boardId === boardId).length >= cfg.maxMailboxesPerBoard) {
        return error(`This tile can hold ${cfg.maxMailboxesPerBoard} mailboxes.`);
      }
      const paid = charge(walletId, cfg.priceMicros);
      if (!paid.ok) return paid;
      const timestamp = now();
      const mailbox = {
        id: randomId("mb"),
        boardId,
        name: cleanName,
        ownerKey,
        renewHash: hashToken(renewToken),
        createdAt: timestamp,
        expiresAt: renewedExpiry(0, timestamp, cfg.periodDays),
      };
      data.mailboxes.push(mailbox);
      persist();
      return { ok: true, mailbox: view(mailbox), wallet: publicWallet(paid.wallet) };
    },

    renew({ mailboxId, renewToken, walletId }) {
      const mailbox = data.mailboxes.find((item) => item.id === mailboxId);
      if (!mailbox) return error("Mailbox not found.");
      if (hashToken(renewToken) !== mailbox.renewHash) return error("Only the mailbox owner can renew it.");
      const paid = charge(walletId, cfg.priceMicros);
      if (!paid.ok) return paid;
      mailbox.expiresAt = renewedExpiry(mailbox.expiresAt, now(), cfg.periodDays);
      persist();
      return { ok: true, mailbox: view(mailbox), wallet: publicWallet(paid.wallet) };
    },

    addMessage(mailboxId, { envelope, createdAt }) {
      const mailbox = data.mailboxes.find((item) => item.id === mailboxId);
      if (!mailbox) return error("Mailbox not found.");
      if (!mailboxActive(mailbox, now())) return error("This mailbox has expired. Only a renewal can reopen it for new messages.");
      const current = messagesFor(mailbox.id);
      if (current.length >= cfg.maxMessagesPerMailbox) {
        return error(`This mailbox is full. It holds ${cfg.maxMessagesPerMailbox} messages.`);
      }
      const cleanEnvelope = cleanMailboxEnvelope(envelope);
      if (!cleanEnvelope) return error("The encrypted message is not valid.");
      const timestamp = Number.isFinite(Number(createdAt)) ? Math.min(Number(createdAt), now()) : now();
      const message = cleanMailboxMessage(
        {
          id: randomId("mm"),
          mailboxId: mailbox.id,
          boardId: mailbox.boardId,
          createdAt: timestamp,
          envelope: cleanEnvelope,
        },
        contract,
      );
      if (!message) return error("The encrypted message is not valid.");
      data.messages.push(message);
      persist();
      return { ok: true, message };
    },
  };
}
