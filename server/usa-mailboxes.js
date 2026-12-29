// Relay store for personal mailboxes on USA map boards. A mailbox belongs to
// one board (map tile) and one owner public key. Creation and renewal cost a
// micro-payment from a demo wallet; messages are encrypted envelopes sent by
// people within 150 m of the board center. The relay never sees plaintext.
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
  formatMicros,
} from "../components/usa-map/web/rules.ts";

const hashToken = (token) => createHash("sha256").update(String(token ?? "")).digest("hex");
const randomId = (prefix) => `${prefix}-${randomBytes(12).toString("hex")}`;

export function createMailboxStore({ dir, now = () => Date.now() }) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "mailboxes.json");
  let data = { mailboxes: [], messages: [], wallets: {} };
  try {
    const loaded = JSON.parse(readFileSync(file, "utf8"));
    data = {
      mailboxes: Array.isArray(loaded.mailboxes) ? loaded.mailboxes : [],
      messages: Array.isArray(loaded.messages) ? loaded.messages : [],
      wallets: loaded.wallets && typeof loaded.wallets === "object" ? loaded.wallets : {},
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
    trialMicros: cfg.trialMicros,
    priceMicros: cfg.priceMicros,
    periodDays: cfg.periodDays,
  });

  const error = (message) => ({ ok: false, error: message });

  /** Demo wallet with trial credit. A wallet id is stored by the client. */
  const getOrCreateWallet = (walletId = "") => {
    const existing = data.wallets[String(walletId || "")];
    if (existing) return { ok: true, wallet: publicWallet(existing) };
    const id = `w-${randomUUID().replace(/-/g, "").slice(0, 20)}`;
    data.wallets[id] = {
      walletId: id,
      balanceMicros: cfg.trialMicros,
      currency: cfg.currency,
      createdAt: now(),
    };
    persist();
    return { ok: true, wallet: publicWallet(data.wallets[id]) };
  };

  const charge = (walletId, amount) => {
    const wallet = data.wallets[String(walletId || "")];
    if (!wallet) return { ok: false, error: "Your demo wallet was not found. Reload the mailboxes tab to get one." };
    if (wallet.balanceMicros < amount) {
      return {
        ok: false,
        error: `Not enough demo credit. A mailbox costs ${formatMicros(amount, cfg.currency)} for ${cfg.periodDays} days.`,
      };
    }
    wallet.balanceMicros -= amount;
    return { ok: true, wallet };
  };

  return {
    now,
    getOrCreateWallet,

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
