# Payout Rail

**Live app:** https://payout-rail-production-802151a1.up.railway.app

A non-custodial multi-recipient payout tool for Solana, built on
[MultiHopper](https://dev-docs.multihopper.com)'s multi-hop routing protocol — pay up to
20 wallets in one transfer, with each sender signing from their own connected wallet.
Currently running live on **Solana mainnet**.

**Read [ARCHITECTURE.md](ARCHITECTURE.md) first** — it explains exactly how MultiHopper
works under the hood (smart contracts, the wrapper-token mechanism, the full money-flow
from sender to recipient) and the risks worth knowing before routing real funds.

This repo contains two separate products built on the same MultiHopper integration:

| | **Web app** (main product) | **Telegram bot** (early prototype) |
|---|---|---|
| Path | `src/api/` + `public/` | `src/bot/` |
| Custody | **Non-custodial** — sender signs with their own Phantom wallet in the browser | **Custodial** — one private key in `.env` signs for everyone who messages it |
| Recipients | Up to 20 per transfer | 1 per transfer |
| Status | The real product — safe for public/multi-user use | Fine for solo testing only; **do not expose publicly** |

## Setup

1. **Install dependencies**
   ```
   npm install
   ```

2. **Create `.env`** from the template:
   ```
   cp .env.example .env
   ```
   Then fill in:
   - `MULTIHOPPER_API_KEY` — an `mh_test_...` devnet key from the
     [devnet dashboard](https://devnet.multihopper.com/developer/dashboard) (register as a
     Provider there first — this also sets up your revenue-share rewards wallet)
   - `SOLANA_PRIVATE_KEY` — only needed for the Telegram bot; the web app never uses this
   - `TELEGRAM_BOT_TOKEN` — only needed if running the bot, from [@BotFather](https://t.me/BotFather)

   `NETWORK=devnet` is the default and safe to leave as-is until you're ready for real funds
   (see [ARCHITECTURE.md §9](ARCHITECTURE.md#9-devnet-vs-mainnet--what-actually-changes-protocol)).

3. **Run the web app** (the main product):
   ```
   npm run web
   ```
   Open `http://localhost:3000`, connect Phantom (set to devnet), add recipients, review
   the quote, and send.

4. **Or run the Telegram bot** (testing only):
   ```
   npm run bot
   ```

## Usage — web app

1. **Connect** — Phantom wallet, set to the same network as `NETWORK` in `.env`
2. **Recipients** — add 1–20 wallet addresses with amounts; addresses are validated live
3. **Review** — see the exact fee breakdown before anything is signed
4. **Send** — approve two wallet prompts (keeper funding, then the full deploy batch in
   one signature) and watch the live progress timeline through to settlement

## Usage — Telegram bot

- `/wallet` — the bot's signing address (it spends from this wallet for every user)
- `/send <amountSOL> <recipientWallet>` — single-recipient transfer
- `/status <transferId>` — check a transfer's status

## Project layout

```
src/
  config.js                   # env loading + NETWORK (devnet/mainnet) switching
  multihopper/
    client.js                 # thin wrapper over the MultiHopper REST API
    transferFlow.js            # bot's orchestration: create -> prepare -> sign -> confirm -> poll
  solana/
    wallet.js                  # bot-only: loads a keypair, signs + broadcasts txs
  api/
    server.js                  # web app's backend — proxies MultiHopper, holds no keys
  bot/
    index.js                   # Telegram bot commands
public/
  index.html, app.js, styles.css   # web app frontend — wallet connect + signing happens here
docs/multihopper/              # mirrored official MultiHopper docs
ARCHITECTURE.md                # how MultiHopper actually works, read before mainnet
```

## Before routing real money

MultiHopper has **not published a smart contract audit** as of this writing — their own
docs say so explicitly. See [ARCHITECTURE.md §5 and §11](ARCHITECTURE.md) for the full
risk discussion and a pre-mainnet checklist. Short version: start small, scale with real
usage, don't self-fund large "test" volume.

The web app enforces a configurable per-transfer safety cap (`MAX_TRANSFER_LAMPORTS` in
`.env`, default 5 SOL) for exactly this reason.
