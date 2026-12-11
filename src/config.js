import "dotenv/config";

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required env var: ${name}. Check your .env file (see .env.example).`
    );
  }
  return value;
}

// NETWORK picks sensible defaults for both MultiHopper's base URL and the Solana RPC
// endpoint. Either can still be overridden individually via their own env var — this
// is just a convenience so switching environments is one line, not four.
const NETWORK = (process.env.NETWORK || "devnet").toLowerCase();
if (!["devnet", "mainnet"].includes(NETWORK)) {
  throw new Error(`NETWORK must be "devnet" or "mainnet", got "${NETWORK}"`);
}

const NETWORK_DEFAULTS = {
  devnet: {
    multihopperBaseUrl: "https://devnet.multihopper.com/api/v1",
    solanaRpcUrl: "https://api.devnet.solana.com",
  },
  mainnet: {
    multihopperBaseUrl: "https://multihopper.com/api/v1",
    solanaRpcUrl: "https://api.mainnet-beta.solana.com",
  },
};

export const config = {
  network: NETWORK,
  isMainnet: NETWORK === "mainnet",
  multihopper: {
    apiKey: required("MULTIHOPPER_API_KEY"),
    baseUrl: process.env.MULTIHOPPER_BASE_URL || NETWORK_DEFAULTS[NETWORK].multihopperBaseUrl,
  },
  solana: {
    // Validated lazily in src/solana/wallet.js so callers that don't need signing
    // (e.g. the web app, which never holds a key) can still boot without it set.
    privateKey: process.env.SOLANA_PRIVATE_KEY || "",
    rpcUrl: process.env.SOLANA_RPC_URL || NETWORK_DEFAULTS[NETWORK].solanaRpcUrl,
  },
  telegram: {
    // Optional on purpose: the web app doesn't need a Telegram bot to run.
    // src/bot/index.js validates this itself before starting, with a clear error.
    botToken: process.env.TELEGRAM_BOT_TOKEN || "",
    // Your own chat ID — where failure alerts from the web app get sent (see src/alert.js).
    // Separate from botToken because the bot needs both to know *what* account to send
    // as and *who* to send to.
    adminChatId: process.env.ADMIN_TELEGRAM_CHAT_ID || "",
  },
};

if (config.isMainnet) {
  // eslint-disable-next-line no-console
  console.warn(
    "⚠️  NETWORK=mainnet — this instance is configured for REAL FUNDS on Solana mainnet. " +
      "MultiHopper has not published a smart contract audit as of 2026-12-06 (see ARCHITECTURE.md §5, §11). " +
      "Keep amounts small until that changes."
  );
}
