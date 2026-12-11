const SOL_MINT = "So11111111111111111111111111111111111111112";
const DEFAULT_HOPS = 7;
const DEFAULT_ARRIVAL_SECONDS = 300;
const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

let connection;
let networkConfig;
let walletPublicKey = null;
let lastQuoteSignature = null; // detects stale quotes if recipients change after reviewing

const els = {
  connectBtn: document.getElementById("connectBtn"),
  walletStatus: document.getElementById("walletStatus"),
  connectError: document.getElementById("connectError"),
  networkBadge: document.getElementById("networkBadge"),

  recipients: document.getElementById("recipients"),
  addRecipientBtn: document.getElementById("addRecipientBtn"),
  totalAmount: document.getElementById("totalAmount"),
  capHint: document.getElementById("capHint"),
  recipientsError: document.getElementById("recipientsError"),
  toReviewBtn: document.getElementById("toReviewBtn"),

  quoteGrid: document.getElementById("quoteGrid"),
  quoteError: document.getElementById("quoteError"),
  backToRecipientsBtn: document.getElementById("backToRecipientsBtn"),
  sendBtn: document.getElementById("sendBtn"),

  progressHint: document.getElementById("progressHint"),
  resultBanner: document.getElementById("resultBanner"),
  timeline: document.getElementById("timeline"),
  techLog: document.getElementById("techLog"),
  newPayoutBtn: document.getElementById("newPayoutBtn"),

  panelHistory: document.getElementById("panel-history"),
  historyList: document.getElementById("historyList"),

  riskAckCheckbox: document.getElementById("riskAckCheckbox"),
};

const panels = {
  connect: document.getElementById("panel-connect"),
  recipients: document.getElementById("panel-recipients"),
  review: document.getElementById("panel-review"),
  progress: document.getElementById("panel-progress"),
};
const stepEls = [...document.querySelectorAll(".step")];

function setStep(n) {
  for (const key of Object.keys(panels)) panels[key].classList.add("hidden");
  [panels.connect, panels.recipients, panels.review, panels.progress][n - 1].classList.remove("hidden");
  stepEls.forEach((el, i) => {
    el.classList.remove("active", "done");
    if (i + 1 < n) el.classList.add("done");
    else if (i + 1 === n) el.classList.add("active");
  });
}

function techLog(message) {
  const ts = new Date().toLocaleTimeString();
  els.techLog.textContent = (els.techLog.textContent === "Waiting…" ? "" : els.techLog.textContent + "\n") + `[${ts}] ${message}`;
  els.techLog.scrollTop = els.techLog.scrollHeight;
}

function explorerUrl(signature) {
  const cluster = networkConfig?.network === "devnet" ? "?cluster=devnet" : "";
  return `https://explorer.solana.com/tx/${signature}${cluster}`;
}

/* ---------- Recipients ---------- */

function addRecipientRow(wallet = "", amount = "") {
  const row = document.createElement("div");
  row.className = "recipient-row";
  row.innerHTML = `
    <input type="text" placeholder="Recipient wallet address" value="${wallet}" class="r-wallet" />
    <input type="number" placeholder="Amount (SOL)" step="0.000000001" value="${amount}" class="r-amount" />
    <button type="button" class="remove-btn" title="Remove">✕</button>
  `;
  const walletInput = row.querySelector(".r-wallet");
  const amountInput = row.querySelector(".r-amount");
  walletInput.addEventListener("input", () => {
    walletInput.classList.toggle("invalid", walletInput.value.trim().length > 0 && !BASE58_RE.test(walletInput.value.trim()));
    updateTotal();
  });
  amountInput.addEventListener("input", updateTotal);
  row.querySelector(".remove-btn").addEventListener("click", () => {
    if (els.recipients.children.length > 1) {
      row.remove();
      updateTotal();
    }
  });
  els.recipients.appendChild(row);
  updateTotal();
}

function getRecipients() {
  return [...els.recipients.querySelectorAll(".recipient-row")].map((row) => ({
    wallet: row.querySelector(".r-wallet").value.trim(),
    amountSol: Number(row.querySelector(".r-amount").value),
  }));
}

function updateTotal() {
  const total = getRecipients().reduce((sum, r) => sum + (r.amountSol > 0 ? r.amountSol : 0), 0);
  els.totalAmount.textContent = `${total.toFixed(9).replace(/\.?0+$/, "")} SOL`;
  updateCapHint(total);
}

function updateCapHint(totalSol) {
  if (!networkConfig?.maxTransferLamports) {
    els.capHint.textContent = "";
    return;
  }
  const capSol = networkConfig.maxTransferLamports / 1e9;
  const overCap = solToLamports(totalSol) > networkConfig.maxTransferLamports;
  els.capHint.textContent = overCap
    ? `Over the limit — max ${capSol} SOL per transfer while this protocol is new.`
    : `Max ${capSol} SOL per transfer while this protocol is new.`;
  els.capHint.classList.toggle("over-cap", overCap);
}

function solToLamports(sol) {
  return Math.round(sol * 1_000_000_000);
}

function validateRecipients() {
  const recipients = getRecipients().filter((r) => r.wallet || r.amountSol);
  if (!recipients.length) return "Add at least one recipient.";
  if (recipients.length > 20) return "MultiHopper supports at most 20 recipients per transfer.";
  for (const r of recipients) {
    if (!BASE58_RE.test(r.wallet)) return `"${r.wallet || "(empty)"}" doesn't look like a valid Solana address.`;
    if (!(r.amountSol > 0)) return `Enter a positive amount for ${r.wallet.slice(0, 6)}…`;
  }
  const wallets = new Set(recipients.map((r) => r.wallet));
  if (wallets.size !== recipients.length) return "Recipient wallets must be distinct.";

  if (networkConfig?.maxTransferLamports) {
    const totalLamports = recipients.reduce((sum, r) => sum + solToLamports(r.amountSol), 0);
    if (totalLamports > networkConfig.maxTransferLamports) {
      return `Total exceeds this deployment's safety cap of ${networkConfig.maxTransferLamports / 1e9} SOL per transfer.`;
    }
  }
  return null;
}

/* ---------- API helper ---------- */

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request to ${path} failed`);
  return data;
}

/* ---------- Wallet ---------- */

async function connectWallet() {
  els.connectError.classList.add("hidden");
  if (!window.solana || !window.solana.isPhantom) {
    els.connectError.textContent = "Phantom wallet not found — install it from phantom.app, then reload this page.";
    els.connectError.classList.remove("hidden");
    return;
  }
  try {
    const resp = await window.solana.connect();
    walletPublicKey = resp.publicKey.toString();
    els.walletStatus.textContent = walletPublicKey;
    els.walletStatus.classList.add("connected");
    els.connectBtn.textContent = "Connected ✓";
    els.connectBtn.disabled = true;
    setStep(2);
    fetchHistory();
  } catch (err) {
    els.connectError.textContent = `Connection failed: ${err.message}`;
    els.connectError.classList.remove("hidden");
  }
}

/* ---------- Transfer history ---------- */

function formatHistoryStatus(status) {
  const labels = {
    pending: "Pending",
    processing: "Processing",
    completed: "Completed",
    failed: "Failed",
    refunded: "Refunded",
    expired: "Expired",
  };
  return labels[status] || status;
}

async function fetchHistory() {
  if (!walletPublicKey) return;
  els.panelHistory.classList.remove("hidden");
  try {
    const rows = await api(`/api/transfers?wallet=${walletPublicKey}`);
    if (!rows.length) {
      els.historyList.innerHTML = `<p class="hint">No transfers yet from this wallet.</p>`;
      return;
    }
    els.historyList.innerHTML = rows
      .map((r) => {
        const sol = (Number(r.amount_total_lamports) / 1e9).toFixed(4);
        const recipientCount = Array.isArray(r.recipients) ? r.recipients.length : 1;
        const when = new Date(r.created_at).toLocaleString();
        return `
          <div class="history-row">
            <div class="history-main">
              <span class="history-id">#${r.transfer_id}</span>
              <span class="history-amount">${sol} SOL → ${recipientCount} recipient${recipientCount === 1 ? "" : "s"}</span>
            </div>
            <div class="history-meta">
              <span class="history-status status-${r.status}">${formatHistoryStatus(r.status)}</span>
              <span class="history-date">${when}</span>
            </div>
          </div>
        `;
      })
      .join("");
  } catch (err) {
    els.historyList.innerHTML = `<p class="hint">Couldn't load transfer history: ${err.message}</p>`;
  }
}

/* ---------- Quote ---------- */

async function fetchQuote() {
  els.quoteError.classList.add("hidden");
  const recipients = getRecipients().filter((r) => r.wallet || r.amountSol);
  const amountRaw = String(recipients.reduce((sum, r) => sum + solToLamports(r.amountSol), 0));

  try {
    const quote = await api("/api/estimate", {
      method: "POST",
      body: JSON.stringify({
        tokenMint: SOL_MINT,
        amountRaw,
        tokenDecimals: 9,
        hops: DEFAULT_HOPS,
        arrivalSeconds: DEFAULT_ARRIVAL_SECONDS,
      }),
    });

    const totalSol = Number(amountRaw) / 1e9;
    const feeSol = Number(quote.percentFeeRaw) / 1e9 + quote.totalFlatFeeLamports / 1e9;
    const netSol = Number(quote.hopAmountRaw) / 1e9;
    const upfrontSol = quote.sol.requiredSolUpFrontLamports / 1e9;

    els.quoteGrid.innerHTML = `
      <div class="quote-item"><div class="k">Recipients</div><div class="v">${recipients.length}</div></div>
      <div class="quote-item"><div class="k">Sending</div><div class="v">${totalSol.toFixed(4)} SOL</div></div>
      <div class="quote-item"><div class="k">Protocol fee</div><div class="v">${feeSol.toFixed(5)} SOL</div></div>
      <div class="quote-item"><div class="k">Recipients receive</div><div class="v">${netSol.toFixed(4)} SOL</div></div>
      <div class="quote-item highlight"><div class="k">Your wallet needs</div><div class="v">${upfrontSol.toFixed(4)} SOL</div></div>
      <div class="quote-item"><div class="k">≈ USD value</div><div class="v">$${quote.usdEquivalent.toFixed(2)}</div></div>
    `;
    lastQuoteSignature = amountRaw;
    return true;
  } catch (err) {
    els.quoteError.textContent = `Couldn't fetch a quote: ${err.message}`;
    els.quoteError.classList.remove("hidden");
    return false;
  }
}

/* ---------- Signing ---------- */

function deserializeTx(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  try {
    return { kind: "versioned", tx: solanaWeb3.VersionedTransaction.deserialize(bytes) };
  } catch {
    return { kind: "legacy", tx: solanaWeb3.Transaction.from(bytes) };
  }
}

async function signAndSend(base64, bundleMeta) {
  const { tx } = deserializeTx(base64);
  const signed = await window.solana.signTransaction(tx);
  const signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false });
  await connection.confirmTransaction(
    { signature, blockhash: bundleMeta.recentBlockhash, lastValidBlockHeight: bundleMeta.lastValidBlockHeight },
    "confirmed"
  );
  return signature;
}

async function signAndSendAll(base64List, bundleMeta) {
  const sigs = [];
  for (const base64 of base64List) sigs.push(await signAndSend(base64, bundleMeta));
  return sigs;
}

/**
 * Signs every transaction in `base64List` in ONE wallet approval (Phantom's
 * signAllTransactions), then broadcasts them one by one. This matters: blockhashes
 * expire in ~60-90s, and asking for a separate approval per transaction leaves too
 * much human click-through time between them, so later ones fail with
 * "Blockhash not found" even though nothing is actually wrong with the transfer.
 */
async function batchSignAndSendAll(base64List, bundleMeta) {
  if (!base64List.length) return [];
  const parsed = base64List.map(deserializeTx);
  const signedTxs = await window.solana.signAllTransactions(parsed.map((p) => p.tx));
  const sigs = [];
  for (const signed of signedTxs) {
    const signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false });
    await connection.confirmTransaction(
      { signature, blockhash: bundleMeta.recentBlockhash, lastValidBlockHeight: bundleMeta.lastValidBlockHeight },
      "confirmed"
    );
    sigs.push(signature);
  }
  return sigs;
}

/* ---------- Timeline ---------- */

function renderTimeline(items) {
  els.timeline.innerHTML = items
    .map(
      (item) => `
      <div class="t-item" data-id="${item.id}">
        <div class="t-icon"></div>
        <div class="t-body">
          <div class="t-title">${item.title}</div>
          <div class="t-sub"></div>
        </div>
      </div>`
    )
    .join("");
}

function setTimelineState(id, state, subHtml = "") {
  const el = els.timeline.querySelector(`[data-id="${id}"]`);
  if (!el) return;
  el.classList.remove("pending", "done", "error");
  el.classList.add(state);
  const icon = el.querySelector(".t-icon");
  icon.textContent = state === "done" ? "✓" : state === "error" ? "✕" : "";
  if (subHtml) el.querySelector(".t-sub").innerHTML = subHtml;
}

function showResultBanner(kind, title, subtitle) {
  els.resultBanner.innerHTML = `
    <div class="result-banner ${kind}">
      <div class="icon">${kind === "success" ? "🎉" : "⚠️"}</div>
      <div class="text"><strong>${title}</strong><span>${subtitle}</span></div>
    </div>`;
}

/* ---------- Risk acknowledgment ---------- */

function syncSendBtnState() {
  els.sendBtn.disabled = !els.riskAckCheckbox.checked;
}

/* ---------- Send flow ---------- */

async function sendPayout() {
  const recipients = getRecipients().filter((r) => r.wallet || r.amountSol);
  const isMulti = recipients.length > 1;
  const amountRaw = String(recipients.reduce((sum, r) => sum + solToLamports(r.amountSol), 0));

  els.sendBtn.disabled = true;
  els.resultBanner.innerHTML = "";
  els.newPayoutBtn.classList.add("hidden");
  els.techLog.textContent = "Waiting…";

  const steps = [
    { id: "create", title: "Creating transfer quote" },
    { id: "prepare", title: "Preparing transaction bundle" },
    { id: "fund", title: "Funding the keeper (1 approval)" },
    { id: "deploy", title: "Deploying route on-chain (1 approval)" },
    { id: "confirm", title: "Recording broadcast with MultiHopper" },
    { id: "settle", title: "Waiting for the route to settle" },
  ];
  renderTimeline(steps);
  setStep(4);

  try {
    setTimelineState("create", "pending");
    techLog("POST /api/transfers");
    const transfer = await api("/api/transfers", {
      method: "POST",
      body: JSON.stringify({
        tokenMint: SOL_MINT,
        amountRaw,
        amountTokens: (Number(amountRaw) / 1e9).toString(),
        tokenDecimals: 9,
        tokenSymbol: "SOL",
        sourceOwner: walletPublicKey,
        ...(isMulti
          ? { destinations: recipients.map((r) => ({ wallet: r.wallet, amountRaw: String(solToLamports(r.amountSol)) })) }
          : { recipientWallet: recipients[0].wallet }),
        hops: DEFAULT_HOPS,
        arrivalSeconds: DEFAULT_ARRIVAL_SECONDS,
        externalId: `web-${Date.now()}`,
      }),
    });
    setTimelineState("create", "done", `Transfer #${transfer.id} · tier ${transfer.pricingTier}`);
    techLog(`Created transfer #${transfer.id}`);

    setTimelineState("prepare", "pending");
    const { preparedTxs } = await api(`/api/transfers/${transfer.id}/prepare`, { method: "POST" });
    setTimelineState("prepare", "done");
    const bundleMeta = {
      recentBlockhash: preparedTxs.recentBlockhash,
      lastValidBlockHeight: preparedTxs.lastValidBlockHeight,
    };

    let keeperFundingSignature;
    if (preparedTxs.keeperFundingTx) {
      setTimelineState("fund", "pending");
      keeperFundingSignature = await signAndSend(preparedTxs.keeperFundingTx, bundleMeta);
      await api(`/api/transfers/${transfer.id}/confirm-broadcast`, {
        method: "POST",
        body: JSON.stringify({ routeInitSignatures: [], keeperFundingSignature }),
      });
      setTimelineState("fund", "done", `<a href="${explorerUrl(keeperFundingSignature)}" target="_blank" rel="noopener">View transaction</a>`);
      techLog(`Keeper funded: ${keeperFundingSignature}`);
    } else {
      setTimelineState("fund", "done", "Already funded");
    }

    setTimelineState("deploy", "pending");
    // Re-prepare right before this phase: /prepare is resumable and hands back a FRESH
    // blockhash. Without this, the blockhash from the very first /prepare call (used
    // above for keeper funding) can age out (~60-90s) by the time a human has clicked
    // through the earlier approval, causing "Blockhash not found" here.
    const { preparedTxs: freshTxs } = await api(`/api/transfers/${transfer.id}/prepare`, { method: "POST" });
    const deployBundleMeta = {
      recentBlockhash: freshTxs.recentBlockhash,
      lastValidBlockHeight: freshTxs.lastValidBlockHeight,
    };

    // Batch everything into ONE wallet approval instead of one popup per transaction —
    // same reasoning: fewer human-paced gaps means the shared blockhash stays valid.
    const routeCount = freshTxs.routeInitTxs.length;
    const hasOrchestrator = Boolean(freshTxs.orchestratorInitTx);
    const sessionCount = freshTxs.sessionInitTxs.length;
    const dispersionCount = freshTxs.dispersionInitTxs ? freshTxs.dispersionInitTxs.length : 0;

    const combinedBase64 = [
      ...freshTxs.routeInitTxs.map((t) => t.base64),
      ...(hasOrchestrator ? [freshTxs.orchestratorInitTx] : []),
      ...freshTxs.sessionInitTxs,
      ...(dispersionCount ? freshTxs.dispersionInitTxs : []),
    ];
    const combinedSignatures = await batchSignAndSendAll(combinedBase64, deployBundleMeta);

    let cursor = 0;
    const routeInitSignatures = combinedSignatures.slice(cursor, (cursor += routeCount));
    const orchestratorInitSignature = hasOrchestrator ? combinedSignatures[cursor++] : undefined;
    const sessionInitSignatures = combinedSignatures.slice(cursor, (cursor += sessionCount));
    const dispersionInitSignatures = dispersionCount
      ? combinedSignatures.slice(cursor, cursor + dispersionCount)
      : undefined;

    setTimelineState("deploy", "done", `${combinedSignatures.length} transaction(s) confirmed in one approval`);
    techLog("Route deployment transactions confirmed on-chain");

    setTimelineState("confirm", "pending");
    const { transfer: updated } = await api(`/api/transfers/${transfer.id}/confirm-broadcast`, {
      method: "POST",
      body: JSON.stringify({
        routeInitSignatures,
        sessionInitSignatures,
        ...(orchestratorInitSignature ? { orchestratorInitSignature } : {}),
        ...(keeperFundingSignature ? { keeperFundingSignature } : {}),
        ...(dispersionInitSignatures ? { dispersionInitSignatures } : {}),
      }),
    });
    setTimelineState("confirm", "done", `Status: ${updated.status}`);

    setTimelineState("settle", "pending");
    const final = await pollStatus(transfer.id);
    if (final && final.status === "completed") {
      setTimelineState("settle", "done", "Delivered to all recipients");
      showResultBanner("success", "Payout complete", `Transfer #${transfer.id} settled successfully.`);
    } else if (final) {
      setTimelineState("settle", "error", `Status: ${final.status}`);
      showResultBanner("error", "Payout did not complete", `Transfer #${transfer.id} ended as "${final.status}".`);
    } else {
      setTimelineState("settle", "done", "Still processing — check back, this is not a failure");
      showResultBanner("success", "Still settling", `Transfer #${transfer.id} is taking a bit longer than usual; it has not failed.`);
    }
    fetchHistory();
    els.newPayoutBtn.classList.remove("hidden");
  } catch (err) {
    const currentPending = els.timeline.querySelector(".pending");
    if (currentPending) setTimelineState(currentPending.dataset.id, "error", err.message);
    showResultBanner("error", "Payout failed", err.message);
    techLog(`ERROR: ${err.message}`);
    els.newPayoutBtn.classList.remove("hidden");
  } finally {
    syncSendBtnState();
  }
}

async function pollStatus(transferId, attempts = 150) {
  for (let i = 0; i < attempts; i++) {
    const transfer = await api(`/api/transfers/${transferId}`);
    if (["completed", "failed", "refunded", "expired"].includes(transfer.status)) {
      return transfer;
    }
    await new Promise((resolve) => setTimeout(resolve, 4000));
  }
  return null;
}

/* ---------- Wiring ---------- */

function resetToStep2() {
  els.riskAckCheckbox.checked = false;
  syncSendBtnState();
  setStep(2);
}

async function init() {
  networkConfig = await api("/api/network-config");
  connection = new solanaWeb3.Connection(networkConfig.rpcUrl, "confirmed");
  els.networkBadge.innerHTML = `<span class="dot"></span> ${networkConfig.network}`;
  if (networkConfig.network === "mainnet") {
    els.networkBadge.style.color = "var(--warn, #fbbf24)";
  }

  addRecipientRow();
  els.addRecipientBtn.addEventListener("click", () => addRecipientRow());
  els.connectBtn.addEventListener("click", connectWallet);

  els.toReviewBtn.addEventListener("click", async () => {
    els.recipientsError.classList.add("hidden");
    const error = validateRecipients();
    if (error) {
      els.recipientsError.textContent = error;
      els.recipientsError.classList.remove("hidden");
      return;
    }
    els.toReviewBtn.disabled = true;
    els.toReviewBtn.textContent = "Fetching quote…";
    const ok = await fetchQuote();
    els.toReviewBtn.disabled = false;
    els.toReviewBtn.textContent = "Continue to review →";
    if (ok) {
      els.riskAckCheckbox.checked = false;
      syncSendBtnState();
      setStep(3);
    }
  });

  els.riskAckCheckbox.addEventListener("change", syncSendBtnState);

  els.backToRecipientsBtn.addEventListener("click", () => setStep(2));
  els.sendBtn.addEventListener("click", sendPayout);
  els.newPayoutBtn.addEventListener("click", resetToStep2);

  setStep(walletPublicKey ? 2 : 1);
}

init();
