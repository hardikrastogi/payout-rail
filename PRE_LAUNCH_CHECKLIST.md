# Pre-launch checklist — trust & visibility gaps

Identified before marketing this to strangers with real money. Four items,
tracked here so progress is easy to check at a glance.

---

## 1. Transfer history — ✅ Done

**What it needs to solve:** right now, if a user closes the tab mid-transfer
or comes back a day later, there's no way to look up "what happened to my
transfer."

**Original plan (localStorage-based):**
- The browser's built-in `localStorage` stores a small record per transfer:
  `{transferId, recipients, amount, timestamp, lastKnownStatus}`, keyed by
  the connected wallet address.
- On wallet connect, read that wallet's stored transfer IDs and call
  MultiHopper's `/transfers/:id` status endpoint for each one to refresh
  status.
- A "My Transfers" section lists these with status badges.
- Limitation: per-browser, per-device only — switch browsers and the list
  is gone (though the transfers themselves are always recoverable from a
  Solana explorer).

**What was actually built instead — a real database, after reconsidering the
localStorage limitation:**
- Provisioned a managed Postgres service on Railway (same project as the app).
- New file `src/db.js` — creates a `transfers` table on startup
  (`initDb()`), and exposes `recordTransfer()`, `updateTransferStatus()`,
  `listTransfersForWallet()`.
- `src/api/server.js` — records a transfer server-side on creation, updates
  its status during the existing polling loop (no separate background job),
  and exposes `GET /api/transfers?wallet=<address>`.
- `public/app.js` / `public/index.html` / `public/styles.css` — a "My
  Transfers" panel that loads on wallet connect and refreshes after each
  send, with colored status badges.

**Net result:** history now survives across devices/browsers, not just one
browser's local storage — a stronger version of the original plan.

---

## 2. Risk acknowledgment checkbox — ✅ Done

**What it needs to solve:** the audit-risk disclaimer only lived in the
footer, where it's easy to never read.

**Plan:** a checkbox + short risk sentence directly above the "Send" button
in the review step, disabling Send until checked. Resets each time the
review step is (re-)entered, not just once per session.

**What was built:**
- `public/index.html` — checkbox + disclosure text above the send button;
  Send button starts `disabled`.
- `public/app.js` — `syncSendBtnState()` ties the button's disabled state to
  the checkbox; the checkbox resets to unchecked every time the review step
  is entered (including after editing recipients or starting another
  payout), so it can't be clicked through once and forgotten.
- `public/styles.css` — amber-tinted callout box styling to match the
  severity of the message.

---

## 3. Cap visibility upfront — ✅ Done

**What it needs to solve:** the 0.5 SOL per-transfer safety cap only
surfaces as a rejection error *after* someone's already typed an amount and
tried to submit.

**What was built:**
- `public/index.html` — a `capHint` line added under the existing "Total to
  send" row.
- `public/app.js` — `updateCapHint()` runs every time the total changes
  (same trigger as the existing total calculation), reading
  `networkConfig.maxTransferLamports` (already fetched on page load via
  `/api/network-config`). Turns red and switches to an "Over the limit…"
  message if the entered total exceeds the cap.
- `public/styles.css` — styling for the hint text and its over-cap red
  state.

Stays in sync automatically if the cap is ever changed, since it reads the
same live config value the backend's validation already uses — no
hardcoded number duplicated in the frontend.

---

## 4. Monitoring/alerting for the operator — ⏳ Not started

**What it needs to solve:** right now, a failed or stuck transfer is only
noticed if a user reports it — there's no visibility otherwise.

**Plan (default choice):** reuse the existing Telegram bot token
(`TELEGRAM_BOT_TOKEN`, already in `.env` from the earlier bot project). Add
a small helper that sends a message like `⚠️ Transfer #1882 failed: <reason>`
to the operator's own chat whenever a transfer's status check comes back
`failed`, or a polling loop times out. Needs one new env var
(`ADMIN_TELEGRAM_CHAT_ID`) so the server knows who to message.

**Alternative considered:** a hosted error-tracking tool (e.g. Sentry free
tier) — gives a proper dashboard instead of chat pings, but requires a new
third-party signup. Telegram was preferred since the bot token already
exists and needs zero new accounts.

---

### Status summary

| # | Item | Status |
|---|------|--------|
| 1 | Transfer history | ✅ Done (Postgres-backed, exceeds original plan) |
| 2 | Risk acknowledgment checkbox | ✅ Done |
| 3 | Cap visibility upfront | ✅ Done |
| 4 | Operator monitoring/alerting | ⏳ Not started |
