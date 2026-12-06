# MultiHopper — Architecture & Money-Flow Reference

This document explains, in detail, how MultiHopper actually works under the hood — the
smart contracts, the on-chain mechanism, and the exact path money takes from a sender
("User A") to a recipient ("User B") — and then maps that onto how **this project**
(Payout Rail) uses it. Read this before putting real money through the mainnet version.

Everything here is sourced directly from MultiHopper's own developer docs
([full mirror](docs/multihopper/full.md)) plus behavior we've verified ourselves against
the live devnet API while building this project. Where something is MultiHopper's design
(not ours), it's marked **[Protocol]**; where it's a decision in our own app, it's marked
**[Our App]**.

---

## 1. The one-sentence version

MultiHopper lets you send tokens from A to B through a chain of intermediate "hops,"
scheduled and enforced entirely on-chain, without ever trusting MultiHopper, a keeper
bot, or any intermediate wallet with custody of your funds along the way.

---

## 2. The three smart contracts **[Protocol]**

Everything that matters for fund safety lives in these three on-chain Solana programs.
Nothing off-chain (API server, keeper, indexer) has authority over funds — they can only
*propose* actions; the programs decide whether to allow them.

| Program | Address | Job |
|---|---|---|
| **MultiHopper Core** | `3jLoS2wbNgtKzieUUxwg6Xhdv6gbZkHDtPWA9ZAgspFh` | Route creation, hop execution, wrap/unwrap, fee collection, provider registration |
| **Orchestrator** | `4TPCmR2uN3hDM1FbTsf7ZtFXwXGSz4u1Kxv5YHj6eruX` | Permissionless engine that breaks route *deployment* into keeper-executable steps |
| **Transfer Hook Guard** | `2JEv3pD6nczEvn1xDXaEzehkJofPPjoQQpnW5nGY3r52` | Token2022 transfer-hook program — enforces that wrapper tokens only move within a valid route |

### Key on-chain accounts

**MultiHopper Core:**

| Account | PDA seed | Holds |
|---|---|---|
| `RouteConfig` | `["route", route_id]` | The immutable route definition: hops, amounts, timing, provider, prepaid_hops |
| `RouteState` | `["state", route_id]` | Mutable execution progress (which hop we're on) |
| `Vault` (SPL) | `["vault_authority", original_mint]` | Holds the **real** deposited tokens until final redemption |
| `SolVault` | `["sol_vault", creator]` | Same, for native SOL routes |
| `WrapperMint` | `["mint_authority", route_id]` | The Token2022 mint for this route's wrapper tokens |
| `Provider` | `["provider", provider_id]` | An integrator's registration (this is what we registered when we got our API key) |
| `FeeSchedule` | `["fee_schedule", provider_id]` | Per-provider fee tiers |

**Orchestrator:**

| Account | PDA seed | Holds |
|---|---|---|
| `OrchestratorConfig` | `["orchestrator"]` | The full deployment step sequence + keeper incentive share |
| `OrchestratorStep` | `["step", orchestrator_id, index]` | One deployment step (fund / wrap), with its own `execute_at` |

---

## 3. The core trick: wrapper tokens, not real tokens, move mid-route **[Protocol]**

This is the single most important thing to understand. **Your original SOL/tokens never
move between hops.** Only a synthetic "wrapper token" moves — the real asset sits locked
in a vault the entire time.

```
Step 1 — DEPOSIT
  User A's real tokens (SOL or SPL) → locked into a program-controlled Vault
  (This is the ONLY time real tokens move, until the very end.)

Step 2 — MINT WRAPPER
  Protocol mints wrapper tokens 1:1 against what's now in the vault
  (Token2022 mint, specific to this one route)

Step 3 — HOP, HOP, HOP... (the "routing" part)
  Wrapper tokens get reassigned from hop-wallet to hop-wallet,
  at scheduled times, WITHOUT each hop wallet signing anything.
  This works because of a Token2022 feature called "permanent delegate" —
  it lets the MultiHopper program move these specific wrapper tokens
  on anyone's behalf, but ONLY these wrapper tokens, and ONLY within
  this one route's valid sequence (enforced by a "transfer hook").

Step 4 — REDEEM
  The FINAL recipient (User B) burns their wrapper tokens.
  The program releases the equivalent REAL tokens from the vault to them.
```

Why bother with this instead of just sending real tokens hop-to-hop directly?
Because that would require every intermediate hop wallet to actively
sign a transaction forwarding the funds — meaning you'd have to trust each one not to
just keep the money, or coordinate real-time multi-party signing. The wrapper-token
trick avoids both: nothing can be stolen mid-route because the *real* asset never
left the vault, and no intermediate party ever has to do anything.

**Invariant that always holds:** `wrapper tokens in circulation == real tokens in vault`.
Enforced by the program — it is not possible to mint more wrapper tokens than the vault
holds, or burn without releasing the matching amount.

---

## 4. Full money flow, User A → User B (base case, single recipient)

This is the complete path, combining the protocol's lifecycle with what our app
specifically does at each step.

```
┌──────────────────────────────────────────────────────────────────────────┐
│ STAGE 0 — QUOTE  (off-chain, no funds move yet)                          │
└──────────────────────────────────────────────────────────────────────────┘
 Our App  → POST /transfers/estimate  → MultiHopper API
          Returns the fee tier, fee amounts, and exactly how much SOL
          User A's wallet needs to hold up front. Nothing on-chain yet.

┌──────────────────────────────────────────────────────────────────────────┐
│ STAGE 1 — CREATE  (writes the route definition on-chain, immutable)      │
└──────────────────────────────────────────────────────────────────────────┘
 Our App  → POST /transfers → MultiHopper API
          API builds (but does not yet broadcast) the route definition:
          hop sequence, recipient(s), hop_amount, timing, our provider_id.
          Transfer status: "quote" → the RouteConfig doesn't exist on-chain
          yet — this just locks in OUR quoted price and the plan.

┌──────────────────────────────────────────────────────────────────────────┐
│ STAGE 2 — DEPLOY  (User A signs; this is where real money first moves)   │
└──────────────────────────────────────────────────────────────────────────┘
 Our App  → POST /transfers/:id/prepare → MultiHopper API
          Returns a bundle of UNSIGNED Solana transactions.

 User A's wallet (Phantom) signs them — OUR APP NEVER HOLDS THIS KEY:
   a) keeperFundingTx  — pays a small SOL fee that incentivizes a keeper
                          bot to actually execute this route later
   b) routeInitTxs     — creates the on-chain RouteConfig (the immutable
                          hop list) + deposits User A's real tokens into
                          the Vault + mints wrapper tokens 1:1
   c) orchestratorInitTx — sets up the Orchestrator's step sequence that
                          will deploy this route (and, on mainnet, pays
                          the compliance screening fee here)
   d) sessionInitTxs   — initializes per-step state accounts the keeper
                          will use to execute the deployment

 Our App  → POST /transfers/:id/confirm-broadcast (x2)  → MultiHopper API
          Reports the signatures. MultiHopper verifies on-chain that
          everything actually landed before advancing the transfer.
          Status → "processing"

┌──────────────────────────────────────────────────────────────────────────┐
│ STAGE 2.5 — COMPLIANCE SCREEN  (mainnet only — automatic, no action)     │
└──────────────────────────────────────────────────────────────────────────┘
          A MultiHopper keeper screens User A's wallet AND every hop AND
          User B against sanctions/risk data, and submits the result
          on-chain. Takes a few seconds. We just keep polling.
          → Clean: proceeds to execution.
          → Flagged: principal refunded to User A, screening fee kept,
            status → "refunded". (No hop ever executes.)

┌──────────────────────────────────────────────────────────────────────────┐
│ STAGE 3 — EXECUTE  (fully automatic, driven by keeper bots, no signing)  │
└──────────────────────────────────────────────────────────────────────────┘
          For each hop in order:
            1. A keeper bot (anyone can run one — "permissionless") submits
               trigger_hop once the hop's scheduled time arrives
            2. MultiHopper Core verifies: right time? previous hop done?
               within prepaid_hops limit?
            3. The program's "permanent delegate" power moves the WRAPPER
               tokens from this hop to the next — the hop wallet itself
               never has to sign anything
            4. Hop marked complete on-chain
          Repeats until the wrapper tokens reach the FINAL hop: User B.

┌──────────────────────────────────────────────────────────────────────────┐
│ STAGE 4 — UNWRAP  (User B redeems — the only other signature needed)    │
└──────────────────────────────────────────────────────────────────────────┘
          User B's wrapper tokens are burned, and the program releases
          the equivalent REAL tokens from the Vault directly to User B.
          Status → "completed". The real tokens have now moved, exactly
          once, from the Vault to User B's wallet.

┌──────────────────────────────────────────────────────────────────────────┐
│ STAGE 5 — RECLAIM  (cleanup, gives some SOL back)                        │
└──────────────────────────────────────────────────────────────────────────┘
          Now-empty on-chain accounts (RouteConfig, OrchestratorConfig,
          step accounts) are closed, and their rent deposits are
          refunded. This is the "reclaimed" phase we saw in testing.
```

**Where does User A's money actually sit at each moment?**

| Point in time | Where the real asset is |
|---|---|
| Before sending | User A's wallet |
| After Stage 2 (deploy) | Locked in the program Vault (wrapper tokens now represent it) |
| During Stage 3 (hops executing) | Still in the Vault — only wrapper tokens are moving |
| After Stage 4 (unwrap) | User B's wallet |

The real asset moves **exactly twice**: once into the vault, once out to the final
recipient. Everything in between is just the wrapper token's "ownership" changing hands
on paper, enforced by the smart contract.

---

## 5. Who signs what, and why it's safe **[Protocol security model]**

| Component | Can it move your funds? |
|---|---|
| **MultiHopper's API server** | No — it only builds unsigned transactions. Nothing executes without your signature. |
| **The keeper/scheduler bot** | No — it can only *trigger* a hop at the right time, as defined on-chain. It cannot redirect funds or skip the sequence. |
| **The indexer** (status tracking) | No — read-only. |
| **MultiHopper the company** | No operator key has special fund authority — it's all program logic. |
| **Intermediate hop wallets** | No — they never hold the real asset or sign anything; the permanent delegate moves wrapper tokens on their "behalf" within the locked route rules. |
| **The smart contracts themselves** | Yes — this is the one thing you *do* have to trust. Bugs here are the real risk. |

> ⚠️ **From MultiHopper's own docs:** *"MultiHopper is in active development. Smart
> contract audits are planned prior to mainnet launch with significant TVL. Do not route
> funds exceeding your risk tolerance until audits are published."*
>
> **This is the single most important line in this document before you put real money
> through the mainnet version.** Check whether an audit has been published before
> scaling volume — start with amounts you could tolerate losing.

Routing does **not** guarantee anonymity — MultiHopper's own challenge page states this
explicitly. All transfers are public on Solana; hops add analysis friction, not real
unlinkability.

---

## 6. Fees — exactly what gets charged, and to whom **[Protocol]**

Two separate commercial fees, both computed on the **hop amount** (what the recipient
actually receives, after fees):

| Fee | Formula | Goes to |
|---|---|---|
| **Percent fee** | `floor(hopAmount × 0.50% )` | Half to MultiHopper, half to us (the registered Provider) — paid atomically in the deploy transaction |
| **Per-hop flat fee** | `flatFeeLamportsPerRoute + flatFeeLamportsPerHop × hops` | 100% to MultiHopper (ramps $0→$50=free, up to a max of 2,000,000 lamports/hop above $500 hop value) |

Plus (network costs, not MultiHopper revenue): rent for the on-chain accounts, Solana
transaction fees, keeper funding fee, and (mainnet only) a **0.002 SOL per-wallet
compliance screening fee** — charged once at deploy, non-refundable even if the route is
later flagged.

**Worked example from the docs** (1 SOL at $120, 3 hops):

| | Lamports |
|---|---|
| Wallet spends (`amountRaw`) | 1,000,000,000 |
| Per-hop flat charge (tier 2, 3 hops) | 1,125,000 |
| Percent fee (0.50%) | 4,969,527 |
| **Recipient receives** | **993,905,472** |
| **Our revenue share (half the percent fee)** | **2,484,763** |

This is exactly how our earlier devnet test (#1874, 0.5 SOL) and web-app test
(#1876, 0.1 SOL) broke down — verified against real on-chain balances both times.

---

## 7. Multi-recipient payouts (our app's main use case) **[Our App]**

MultiHopper natively supports paying up to 20 wallets from a single route
(`destinations` field instead of `recipientWallet`). The flow is identical to the
diagram above, except Stage 4 (unwrap) happens once per destination, and the fee is
split proportionally across the recipients' shares. This is the feature our **Payout
Rail** web app is built around — one sender, many recipients, one transfer.

---

## 8. Our app's own architecture — and why it's non-custodial **[Our App]**

```
┌────────────┐      HTTPS       ┌──────────────┐      HTTPS      ┌───────────────┐
│  Browser    │ ───────────────▶│  Our server   │ ──────────────▶│  MultiHopper   │
│ (Phantom    │                 │  (Express,    │                │  API           │
│  wallet)    │ ◀─────────────── │  src/api/)    │ ◀────────────── │                │
└────────────┘      JSON        └──────────────┘      JSON       └───────────────┘
      │                                                                   │
      │  Signs transactions directly                                     │
      │  (our server NEVER sees a private key)                           │
      ▼                                                                   ▼
  Solana RPC  ◀─────────────────── broadcast signed txs ─────────────────┘
```

- **Our server** (`src/api/server.js`) is a thin, stateless proxy: it forwards
  create/prepare/confirm/status calls to MultiHopper using **our** API key (which
  identifies *us* as the integrator for fee-share purposes), but it never touches
  anyone's funds or private keys.
- **The sender's browser** does all the signing, using their own connected Phantom
  wallet. This matches MultiHopper's own trust model exactly: the API/server layer
  provides convenience, the signature (and the on-chain program) provides the actual
  guarantee.
- A separate, older piece of this project (`src/bot/`, the Telegram bot) uses a
  **custodial** model instead — one private key in `.env` signs for whoever messages
  it. That was fine for solo devnet testing but **must not** be exposed to other real
  users with real funds; the web app is the correct architecture for that.

---

## 9. Devnet vs. mainnet — what actually changes **[Protocol]**

| | Devnet (what we've tested on) | Mainnet (real money) |
|---|---|---|
| API key prefix | `mh_test_...` | `mh_live_...` |
| Base URL | `https://devnet.multihopper.com/api/v1` | `https://multihopper.com/api/v1` |
| Solana cluster | devnet | mainnet-beta |
| Compliance screening | Off by default (may be toggled for testing) | **Always on** |
| Funds | Free devnet SOL | Real money — **irreversible** |
| Counts toward challenge volume? | **No** | Yes, this is the only volume that counts |

A devnet key and a mainnet key are from **completely separate deployments** — you
register as a Provider again on `multihopper.com`'s dashboard, get a new `mh_live_` key,
and your devnet Provider registration/rewards wallet does not carry over.

---

## 10. What can go wrong, and who absorbs it **[Protocol, verified against docs]**

| Scenario | What happens | Who's affected |
|---|---|---|
| A hop executes "too early" | Transaction simply fails on-chain (clock check) | No one — it's retried later automatically by any keeper |
| The scheduled keeper goes offline | Hop stays pending forever, until ANY keeper (anyone) triggers it | No one — permissionless execution means it's never stuck on one operator |
| Deploy step fails on-chain | `refund_failed_step` returns deposited funds to the creator | Sender gets their money back |
| A wallet is flagged (compliance) | Principal refunded, screening fee kept, no hops ever run | Sender loses only the small screening fee |
| Our server crashes mid-flow | Nothing is lost — `/prepare` is resumable, picks up where broadcasting left off | Just a retry needed |
| Smart contract bug (the real risk) | **Not mitigated by anything in this doc** | Whoever has funds routed when it happens |

---

## 11. Checklist before going to mainnet

- [x] Check whether MultiHopper has published a smart contract audit yet — **checked 2026-12-06: still unaudited.** Docs explicitly say "planned prior to mainnet launch with significant TVL," no audit firm named, no report linked. Treat every dollar routed as at-risk to a potential contract bug; start small and scale with real usage, not with self-funded volume.
- [ ] Register a new Provider / get a `mh_live_` key on `multihopper.com` (not devnet)
- [ ] Switch `MULTIHOPPER_BASE_URL` and `SOLANA_RPC_URL` in `.env` to mainnet values
- [ ] Start with small real amounts before trusting it with anything significant
- [ ] Make sure the rewards wallet holds the Solana rent-exempt minimum (`MH_091` otherwise)
- [ ] Re-confirm fee math via `/estimate` live rather than assuming devnet numbers hold
- [ ] Decide and disclose clearly to users: this routes funds through hops for privacy from casual on-chain analysis, but **does not guarantee anonymity** — say this honestly in your own UI, don't oversell it

---

*Sources: [docs/multihopper/full.md](docs/multihopper/full.md) (official MultiHopper
developer docs, mirrored locally) and hands-on verification during this project's
devnet testing (transfers #1874–#1876).*
