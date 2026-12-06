import TelegramBot from "node-telegram-bot-api";
import { config } from "../config.js";
import { getPublicKey } from "../solana/wallet.js";
import { sendTransfer, pollUntilDone, PollTimeoutError } from "../multihopper/transferFlow.js";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const DEFAULT_HOPS = 7;
const DEFAULT_ARRIVAL_SECONDS = 300;

if (!config.telegram.botToken) {
  throw new Error(
    "Missing required env var: TELEGRAM_BOT_TOKEN. Check your .env file (see .env.example)."
  );
}

const bot = new TelegramBot(config.telegram.botToken, { polling: true });

// node-telegram-bot-api's underlying HTTP calls (sendMessage, polling) can reject on
// transient network errors (e.g. ECONNRESET). Node kills the whole process on an
// unhandled rejection by default — catch everything so a network blip never takes
// down a transfer that's mid-flight.
function safeSend(chatId, text, opts) {
  return bot.sendMessage(chatId, text, opts).catch((err) => {
    console.error(`Failed to send Telegram message to ${chatId}:`, err.message);
  });
}

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection (ignored, bot stays alive):", reason);
});

bot.onText(/^\/start$/, (msg) => {
  safeSend(
    msg.chat.id,
    [
      "👋 MultiHopper devnet bot.",
      "",
      "Commands:",
      "/wallet — show the wallet this bot signs transfers from",
      "/send <amountSOL> <recipientWallet> — send devnet SOL via a MultiHopper multi-hop transfer",
      "/status <transferId> — check a transfer's status",
    ].join("\n")
  );
});

bot.onText(/^\/wallet$/, (msg) => {
  try {
    safeSend(msg.chat.id, `Signing wallet: \`${getPublicKey()}\``, { parse_mode: "Markdown" });
  } catch (err) {
    safeSend(msg.chat.id, `⚠️ ${err.message}`);
  }
});

bot.onText(/^\/send (\S+) (\S+)$/, async (msg, match) => {
  const chatId = msg.chat.id;
  const [, amountSolStr, recipientWallet] = match;

  const amountSol = Number(amountSolStr);
  if (!Number.isFinite(amountSol) || amountSol <= 0) {
    safeSend(chatId, "⚠️ Amount must be a positive number, e.g. /send 0.1 <wallet>");
    return;
  }

  const amountRaw = String(Math.round(amountSol * 1_000_000_000)); // SOL has 9 decimals
  const onProgress = (text) => safeSend(chatId, text);

  try {
    const transferId = await sendTransfer(
      {
        tokenMint: SOL_MINT,
        amountRaw,
        amountTokens: amountSolStr,
        tokenDecimals: 9,
        tokenSymbol: "SOL",
        recipientWallet,
        hops: DEFAULT_HOPS,
        arrivalSeconds: DEFAULT_ARRIVAL_SECONDS,
        externalId: `tg-${chatId}-${Date.now()}`,
      },
      onProgress
    );

    safeSend(chatId, `Watching transfer #${transferId} until it settles…`);
    const finalTransfer = await pollUntilDone(transferId);
    safeSend(
      chatId,
      `✅ Transfer #${transferId} finished with status: *${finalTransfer.status}*`,
      { parse_mode: "Markdown" }
    );
  } catch (err) {
    if (err instanceof PollTimeoutError) {
      safeSend(chatId, `⏳ ${err.message}`);
    } else {
      safeSend(chatId, `❌ Transfer failed: ${err.message}`);
    }
  }
});

bot.onText(/^\/status (\d+)$/, async (msg, match) => {
  const chatId = msg.chat.id;
  const transferId = Number(match[1]);
  try {
    const { getTransfer } = await import("../multihopper/client.js");
    const transfer = await getTransfer(transferId);
    safeSend(
      chatId,
      `Transfer #${transferId}: *${transfer.status}* (phase: ${transfer.phase}, hops ${transfer.progress?.hopsCompleted ?? "?"}/${transfer.progress?.hopsTotal ?? "?"})`,
      { parse_mode: "Markdown" }
    );
  } catch (err) {
    safeSend(chatId, `⚠️ ${err.message}`);
  }
});

bot.on("polling_error", (err) => {
  console.error("Telegram polling error:", err.message);
});

console.log("MultiHopper Telegram bot is running (devnet).");
console.log(`Signing wallet: ${config.solana.privateKey ? getPublicKey() : "(not configured — set SOLANA_PRIVATE_KEY)"}`);
