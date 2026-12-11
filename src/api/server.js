import express from "express";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "../config.js";
import {
  estimateTransfer,
  createTransfer,
  prepareTransfer,
  confirmBroadcast,
  getTransfer,
} from "../multihopper/client.js";
import { initDb, recordTransfer, updateTransferStatus, listTransfersForWallet } from "../db.js";
import { notifyAdmin } from "../alert.js";

const FINAL_STATUSES = ["completed", "failed", "refunded", "expired"];
const FAILURE_STATUSES = ["failed", "refunded", "expired"];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public");

// Defense in depth: the browser already validates this, but a public server must
// never trust client-side checks alone. Solana addresses are base58, 32-44 chars.
const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// Safety cap while this is new and unaudited (see ARCHITECTURE.md §5, §11) — keeps
// any single transfer small by default. Raise via MAX_TRANSFER_LAMPORTS once you
// trust the flow with real volume. Default: 5 SOL.
const MAX_TRANSFER_LAMPORTS = Number(process.env.MAX_TRANSFER_LAMPORTS || 5_000_000_000);

const app = express();
app.use(express.json());
app.use(express.static(PUBLIC_DIR));

// This server never holds a private key. Every endpoint below is a thin, validated
// proxy onto the MultiHopper API — signing always happens in the browser with the
// sender's own connected wallet (see public/app.js). sourceOwner/destinations come
// from the request body, supplied by whoever is actually paying.

// General ceiling on API traffic per IP — cheap insurance against scripted abuse.
app.use(
  "/api/",
  rateLimit({ windowMs: 60_000, max: 60, standardHeaders: true, legacyHeaders: false })
);

// Tighter limit specifically on creating transfers — this is the endpoint that
// actually sets money in motion, so it gets stricter throttling than read/estimate calls.
const createTransferLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many transfers created from this IP recently. Please wait and try again." },
});

function asyncRoute(handler) {
  return (req, res) => {
    handler(req, res).catch((err) => {
      console.error("API error:", err.message);
      res.status(err.status || 500).json({ error: err.message || "Internal error" });
    });
  };
}

app.post(
  "/api/estimate",
  asyncRoute(async (req, res) => {
    const { tokenMint, amountRaw, tokenDecimals, hops, arrivalSeconds } = req.body;
    const result = await estimateTransfer({ tokenMint, amountRaw, tokenDecimals, hops, arrivalSeconds });
    res.json(result);
  })
);

app.post(
  "/api/transfers",
  createTransferLimiter,
  asyncRoute(async (req, res) => {
    const {
      tokenMint,
      amountRaw,
      amountTokens,
      tokenDecimals,
      tokenSymbol,
      sourceOwner,
      recipientWallet,
      destinations,
      hops,
      arrivalSeconds,
      externalId,
    } = req.body;

    if (!sourceOwner || !BASE58_RE.test(sourceOwner)) {
      return res.status(400).json({ error: "sourceOwner (your connected wallet) is required and must be a valid Solana address" });
    }
    if (!recipientWallet && !destinations) {
      return res.status(400).json({ error: "Provide recipientWallet or destinations" });
    }
    if (recipientWallet && !BASE58_RE.test(recipientWallet)) {
      return res.status(400).json({ error: "recipientWallet is not a valid Solana address" });
    }
    if (destinations) {
      if (!Array.isArray(destinations) || destinations.length === 0 || destinations.length > 20) {
        return res.status(400).json({ error: "destinations must be an array of 1-20 entries" });
      }
      for (const d of destinations) {
        if (!d.wallet || !BASE58_RE.test(d.wallet)) {
          return res.status(400).json({ error: `Invalid destination wallet: ${d.wallet}` });
        }
        if (!d.amountRaw || Number(d.amountRaw) <= 0) {
          return res.status(400).json({ error: `Invalid amount for destination ${d.wallet}` });
        }
      }
    }
    if (!amountRaw || Number(amountRaw) <= 0) {
      return res.status(400).json({ error: "amountRaw must be a positive number" });
    }
    if (Number(amountRaw) > MAX_TRANSFER_LAMPORTS) {
      return res.status(400).json({
        error: `This transfer exceeds the current per-transfer safety cap (${MAX_TRANSFER_LAMPORTS / 1e9} SOL). Contact the operator to raise it.`,
      });
    }

    const result = await createTransfer({
      tokenMint,
      amountRaw,
      amountTokens,
      tokenDecimals,
      tokenSymbol,
      sourceOwner,
      recipientWallet,
      destinations,
      hops,
      arrivalSeconds,
      externalId,
    });

    await recordTransfer({
      transferId: String(result.id),
      walletAddress: sourceOwner,
      recipients: destinations || [{ wallet: recipientWallet, amountRaw }],
      amountTotalLamports: Number(amountRaw),
    });

    res.json(result);
  })
);

app.post(
  "/api/transfers/:id/prepare",
  asyncRoute(async (req, res) => {
    const result = await prepareTransfer(Number(req.params.id));
    res.json(result);
  })
);

app.post(
  "/api/transfers/:id/confirm-broadcast",
  asyncRoute(async (req, res) => {
    const result = await confirmBroadcast(Number(req.params.id), req.body);
    res.json(result);
  })
);

app.get(
  "/api/transfers/:id",
  asyncRoute(async (req, res) => {
    const result = await getTransfer(Number(req.params.id));
    if (FINAL_STATUSES.includes(result.status)) {
      await updateTransferStatus(String(result.id), result.status);
    }
    if (FAILURE_STATUSES.includes(result.status)) {
      notifyAdmin(`⚠️ Transfer #${result.id} ended as "${result.status}" (network: ${config.network}).`);
    }
    res.json(result);
  })
);

// Lists a wallet's past transfers from our own database (not MultiHopper's API) so
// a sender can see their history across visits, independent of browser/localStorage.
app.get(
  "/api/transfers",
  asyncRoute(async (req, res) => {
    const { wallet } = req.query;
    if (!wallet || !BASE58_RE.test(wallet)) {
      return res.status(400).json({ error: "wallet query param is required and must be a valid Solana address" });
    }
    const rows = await listTransfersForWallet(wallet);
    res.json(rows);
  })
);

// Tells the browser which Solana RPC + cluster to use, without hardcoding it client-side.
app.get("/api/network-config", (req, res) => {
  res.json({
    rpcUrl: config.solana.rpcUrl,
    baseUrl: config.multihopper.baseUrl,
    network: config.network,
    maxTransferLamports: MAX_TRANSFER_LAMPORTS,
  });
});

const port = process.env.PORT || 3000;
initDb()
  .catch((err) => console.error("Database init failed:", err.message))
  .finally(() => {
    app.listen(port, () => {
      console.log(`Payout web app running at http://localhost:${port}`);
    });
  });
