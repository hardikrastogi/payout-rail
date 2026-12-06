import axios from "axios";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";

const http = axios.create({
  baseURL: config.multihopper.baseUrl,
  headers: {
    "x-api-key": config.multihopper.apiKey,
    "Content-Type": "application/json",
  },
});

// Surface MultiHopper's structured error payloads instead of a generic Axios error.
http.interceptors.response.use(
  (res) => res,
  (err) => {
    // Always log the raw response so a shape we don't expect is still diagnosable,
    // instead of silently producing "undefined: undefined".
    console.error(
      "MultiHopper API error:",
      err.response?.status,
      JSON.stringify(err.response?.data ?? err.message)
    );

    const apiError = err.response?.data?.error;
    if (apiError && typeof apiError === "object" && (apiError.code || apiError.message)) {
      const e = new Error(`${apiError.code}: ${apiError.message}`);
      e.code = apiError.code;
      e.status = err.response.status;
      throw e;
    }
    if (typeof apiError === "string") {
      const e = new Error(apiError);
      e.status = err.response.status;
      throw e;
    }
    if (err.response) {
      const e = new Error(
        `HTTP ${err.response.status}: ${JSON.stringify(err.response.data)}`
      );
      e.status = err.response.status;
      throw e;
    }
    throw err;
  }
);

function idempotencyHeader() {
  return { "Idempotency-Key": randomUUID() };
}

/**
 * Step 1 (optional): quote fees before creating a transfer.
 * POST /transfers/estimate
 */
export async function estimateTransfer({ tokenMint, amountRaw, tokenDecimals, hops, arrivalSeconds }) {
  const { data } = await http.post("/transfers/estimate", {
    tokenMint,
    amountRaw,
    tokenDecimals,
    hops,
    arrivalSeconds,
  });
  return data;
}

/**
 * Step 2: create the transfer, locking in a quote.
 * POST /transfers
 */
export async function createTransfer({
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
}) {
  const { data } = await http.post(
    "/transfers",
    {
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
    },
    { headers: idempotencyHeader() }
  );
  return data;
}

/**
 * Step 3: get the unsigned transaction bundle to sign + broadcast.
 * Resumable — safe to call again after a partial broadcast.
 * POST /transfers/:id/prepare
 */
export async function prepareTransfer(transferId) {
  // Fastify rejects both a truly empty body with Content-Type: application/json
  // (FST_ERR_CTP_EMPTY_JSON_BODY) and no Content-Type header at all
  // (FST_ERR_CTP_INVALID_MEDIA_TYPE). Sending `{}` satisfies both.
  const { data } = await http.post(
    `/transfers/${transferId}/prepare`,
    {},
    { headers: idempotencyHeader() }
  );
  return data;
}

/**
 * Step 4: report broadcast signatures. Called TWICE in the normal flow:
 *  - immediately after keeperFundingTx lands, with just keeperFundingSignature
 *    and routeInitSignatures: []
 *  - again after every remaining tx has confirmed on-chain, with the full set
 * POST /transfers/:id/confirm-broadcast
 */
export async function confirmBroadcast(transferId, payload) {
  const { data } = await http.post(
    `/transfers/${transferId}/confirm-broadcast`,
    payload,
    { headers: idempotencyHeader() }
  );
  return data;
}

/**
 * Step 5: poll transfer status.
 * GET /transfers/:id
 */
export async function getTransfer(transferId) {
  const { data } = await http.get(`/transfers/${transferId}`);
  return data;
}
