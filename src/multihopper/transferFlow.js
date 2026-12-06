import { createTransfer, prepareTransfer, confirmBroadcast, getTransfer } from "./client.js";
import { getPublicKey, signAndSend, signAndSendAll } from "../solana/wallet.js";

const TERMINAL_STATUSES = new Set(["completed", "failed", "refunded", "expired"]);

/**
 * Runs the full MultiHopper transfer flow for a single-recipient SOL/SPL transfer:
 *   create -> prepare -> broadcast (in order) -> confirm-broadcast (x2) -> poll status
 *
 * `onProgress(message)` is called with short human-readable updates so a caller
 * (e.g. the Telegram bot) can relay them to the user as the flow advances.
 *
 * This is a straightforward, non-resumed implementation matching the quickstart flow.
 * If a broadcast step fails partway through, re-running /prepare for the same
 * transferId (see the docs' "resumable" notes) is the recovery path — not handled here.
 */
export async function sendTransfer(
  { tokenMint, amountRaw, amountTokens, tokenDecimals, tokenSymbol, recipientWallet, hops, arrivalSeconds, externalId },
  onProgress = () => {}
) {
  const sourceOwner = getPublicKey();

  onProgress("Creating transfer quote…");
  const { id: transferId, pricingTier, percentFeeBps } = await createTransfer({
    tokenMint,
    amountRaw,
    amountTokens,
    tokenDecimals,
    tokenSymbol,
    sourceOwner,
    recipientWallet,
    hops,
    arrivalSeconds,
    externalId,
  });
  onProgress(`Transfer #${transferId} created (tier: ${pricingTier}, fee: ${percentFeeBps} bps).`);

  onProgress("Preparing transaction bundle…");
  const { preparedTxs } = await prepareTransfer(transferId);
  const bundleMeta = {
    recentBlockhash: preparedTxs.recentBlockhash,
    lastValidBlockHeight: preparedTxs.lastValidBlockHeight,
  };

  // 1. Keeper funding — broadcast first, confirm immediately (docs: "record right away").
  let keeperFundingSignature;
  if (preparedTxs.keeperFundingTx) {
    onProgress("Funding keeper…");
    keeperFundingSignature = await signAndSend(preparedTxs.keeperFundingTx, bundleMeta);
    await confirmBroadcast(transferId, {
      routeInitSignatures: [],
      keeperFundingSignature,
    });
  }

  // 2. Everything else, broadcast in order: routeInitTxs -> orchestratorInitTx -> sessionInitTxs.
  onProgress("Deploying route on-chain…");
  const routeInitSignatures = preparedTxs.routeInitTxs.length
    ? await signAndSendAll(preparedTxs.routeInitTxs.map((t) => t.base64), bundleMeta)
    : [];

  let orchestratorInitSignature;
  if (preparedTxs.orchestratorInitTx) {
    orchestratorInitSignature = await signAndSend(preparedTxs.orchestratorInitTx, bundleMeta);
  }

  const sessionInitSignatures = preparedTxs.sessionInitTxs.length
    ? await signAndSendAll(preparedTxs.sessionInitTxs, bundleMeta)
    : [];

  onProgress("All transactions confirmed on-chain. Recording broadcast…");
  const finalPayload = {
    routeInitSignatures,
    sessionInitSignatures,
    ...(orchestratorInitSignature ? { orchestratorInitSignature } : {}),
    ...(keeperFundingSignature ? { keeperFundingSignature } : {}),
  };
  const { transfer } = await confirmBroadcast(transferId, finalPayload);

  onProgress(`Transfer #${transferId} is now "${transfer.status}". Handing off to the keeper network…`);
  return transferId;
}

/**
 * Polls GET /transfers/:id until it reaches a terminal status, or `timeoutMs` elapses.
 */
export class PollTimeoutError extends Error {
  constructor(transferId) {
    super(
      `Still waiting on transfer #${transferId} after the polling window — it has not failed, ` +
        `the keeper just hasn't finished yet. Check again with /status ${transferId}.`
    );
    this.name = "PollTimeoutError";
    this.transferId = transferId;
  }
}

// Default timeout comfortably exceeds the longest arrivalSeconds we ever pass (300s),
// since the last hop is scheduled right around that mark, not safely before it.
export async function pollUntilDone(transferId, { intervalMs = 4000, timeoutMs = 10 * 60 * 1000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const transfer = await getTransfer(transferId);
    if (TERMINAL_STATUSES.has(transfer.status)) {
      return transfer;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new PollTimeoutError(transferId);
}
