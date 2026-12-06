# MultiHopper

> This file is very large and may be truncated. For an index of this content, please refer to https://dev-docs.multihopper.com/llms.txt instead.

# EVM chains
Source: https://dev-docs.multihopper.com/api-reference/evm

Chains, quotes and prepared settlement-route transfers on EVM chains (/chains, /evm/*)

These endpoints run [EVM transfers](/guides/evm-chains). They use the same API key, error body and rate-limit
headers as every other endpoint. MultiHopper builds every transaction; you sign and broadcast them.

> [!NOTE]
>
> Production: BNB Chain (native BNB). Devnet: BNB Chain testnet, Arbitrum Sepolia, Robinhood Chain testnet. A test key
> (`mh_test_…`) can only use testnets.

## Endpoints

| Method | Path | |
| - | - | - |
| `GET` | `/api/v1/chains` | Every chain your key can use: Solana and the EVM chains |
| `POST` | `/api/v1/evm/quote` | Fees for a transfer, with no side effects |
| `POST` | `/api/v1/evm/transfers` | Create a transfer, `flow: "prepared"` (requires an `Idempotency-Key`) |
| `POST` | `/api/v1/evm/transfers/{transferId}/prepare` | This round's unsigned transactions |
| `POST` | `/api/v1/evm/transfers/{transferId}/confirm-broadcast` | Report the hashes you broadcast |
| `POST` | `/api/v1/evm/transfers/{transferId}/recover` | Unsigned sweeps of your route wallets back to your payer |
| `GET` | `/api/v1/evm/transfers/{transferId}` | A transfer, its round and next step, and its route's state read from the chain |
| `GET` | `/api/v1/evm/transfers` | Your transfers, newest first (`?chain=`, `?limit=`, `?beforeId=`) |
| `GET` / `PUT` | `/api/v1/evm/rewards-wallet` | Your EVM payout address for the revenue share |

## List chains

`GET /api/v1/chains`

```json theme={null}
{
  "chains": [
    { "chain": "solana", "type": "solana", "name": "Solana", "endpoints": "/api/v1/transfers" },
    {
      "chain": "bnb-testnet", "chainId": 97, "type": "evm", "routeType": "settlement", "testnet": true,
      "name": "BNB testnet", "nativeSymbol": "BNB", "explorer": "https://testnet.bscscan.com",
      "hops": { "min": 1, "max": 16 }, "chambers": { "min": 3, "max": 8 },
      "assets": [
        { "symbol": "tBNB", "address": "0x0000000000000000000000000000000000000000", "decimals": 18, "native": true, "minAmountRaw": "100000000000000" },
        { "symbol": "USDT", "address": "0x83E867b4C086e08659b159690B58951494aae69E", "decimals": 18, "native": false, "minAmountRaw": "100000000000000" }
      ]
    }
  ]
}
```

Wherever a request takes `chain`, pass the `chain` key or the `chainId`. Wherever it takes `asset`, pass the
address, the symbol, or `"native"`.

## Quote

`POST /api/v1/evm/quote` with `{ chain, asset, amountRaw, hops, chambers? }`. `amountRaw` is what the
**destination receives**, in base units, as a string.

The response has:

* `fees.protocolFeeRaw` (in the asset) and `fees.screeningFeeWei`: exact.
* `fees.keeperPrepayWei`, `fees.routeWalletGasWei` and `gasPriceWei`: estimates at today's gas price, the keeper
  prepayment for a sample schedule.
* `prepared.payerNeedsByRouteWallets`: what your payer holds for a prepared transfer with 0, 1, 2 or 3 route wallets.
  Use this one. (`payer.nativeWei` is the older SDK flow's total, which always uses 3 route wallets.)
* `revenueShare`, when your rewards wallet is set.

Without `chambers` the quote prices 8, the most a transfer can pick at random (3–8), so it is an upper bound to fund
the payer from. Pass `chambers` to the quote and to create for exactly matching numbers.

## Create a transfer

`POST /api/v1/evm/transfers` with an `Idempotency-Key` header. It is the only EVM call that needs one: `prepare`,
`confirm-broadcast` and `recover` are safe to repeat as they are.

| Field | | |
| - | - | - |
| `flow` | required | `"prepared"` |
| `chain`, `asset`, `amountRaw`, `hops` | required | As for the quote |
| `payer` | required | Your wallet: it funds the transfer |
| `destination` | required | Who receives the amount |
| `refundTo` | optional | Where the amount returns if the route expires undelivered. Default: the payer |
| `routeWallets` | optional | 0–3 fresh addresses you control (see [Route wallets](/guides/evm-chains#route-wallets)). Not a privacy feature |
| `chambers` | optional | 3–8. Default: random |
| `waypoints` | optional | Your addresses for the hops before the destination (`hops - 1`, `null` = a fresh address) |
| `timing` | optional | `{ arrivalAt }` (unix seconds) or `{ holdSeconds: [...] }` (`hops - 1` values) |
| `externalId` | optional | Your id, unique per integration |

The response:

```json theme={null}
{
  "transfer": { "id": 42, "status": "created", "chain": "bnb-testnet", "amountRaw": "100000000000000", "chambers": 5, "...": "..." },
  "prepared": {
    "flow": "prepared", "stage": "round1", "round": 1, "rounds": 3,
    "payer": "0x…", "roles": { "funder": "0x…", "conductor": "0x…", "creator": "0x…" },
    "payerNeeds": { "nativeWei": "1888420000000000", "tokenRaw": "0" },
    "fees": { "protocolFeeRaw": "500000000000", "screeningFeeWei": "400000000000000", "keeperPrepayWei": "201600000000000" },
    "deadline": 1796014398,
    "transactions": [{ "id": "pay-screening", "round": 1, "status": "pending", "...": "..." }]
  },
  "recipients": { "feeTreasury": "0x…", "keeper": "0x…", "factory": "0x…", "protocolConfig": "0x…" },
  "plan": {
    "asset": "0x0000000000000000000000000000000000000000", "creator": "0x…", "principal": "100000000000000",
    "deadline": "1796014398", "routeContext": "0x…", "recoveryCommitment": "0x…", "path": ["0x…", "0x…"],
    "terminalCommitment": "0x…", "parts": ["…"], "key": { "x": "…", "y": "…" }
  },
  "openings": {
    "destination": { "to": "0x…", "salt": "0x…" },
    "waypoints": [{ "to": "0x…", "salt": "0x…" }],
    "refund": { "to": "0x…", "salt": "0x…" },
    "routeContext": "0x…"
  },
  "next": { "action": "prepare", "method": "POST", "path": "/api/v1/evm/transfers/42/prepare" }
}
```

> [!WARNING]
>
> `openings` is returned **only here**. Store it: with `plan` it lets you [verify the route's
> commitments](/guides/evm-chains#verify-the-route) and refund the route yourself after its deadline.

## Prepare

`POST /api/v1/evm/transfers/{transferId}/prepare` (no body). It returns the transactions of the current round that
are not confirmed yet, with fresh fees and nonces, so calling it again is always safe.

Sign the top-level `transactions`. The response also carries `transfer`, and `prepared`, whose own `transactions` list
is the status of every transaction of the transfer (`pending` or `confirmed`, with its hash), for display only.

```json theme={null}
{
  "transactions": [
    {
      "id": "pay-screening", "round": 1, "order": 1, "signer": "0x…", "roles": ["conductor"],
      "what": "pay the compliance screening fee to the fee treasury (paid before screening, not refunded)",
      "waitForReceipt": true,
      "tx": {
        "chainId": 97, "type": "legacy", "from": "0x…", "to": "0x…", "nonce": 0, "value": "400000000000000",
        "data": "0x", "gas": "21000", "gasPrice": "100000000", "serialized": "0x…"
      }
    }
  ],
  "next": { "action": "sign_and_broadcast", "then": { "method": "POST", "path": "/api/v1/evm/transfers/42/confirm-broadcast" } }
}
```

Sign each `tx` with the wallet in `signer`, exactly as given. Broadcast them in `order`, waiting for each receipt
before the next: a wallet is funded by the transaction before it. `type` is `legacy` (`gasPrice`) or `eip1559`
(`maxFeePerGas`, `maxPriorityFeePerGas`), whichever the chain needs.

| Round | Transaction ids |
| - | - |
| 1 | `fund`, `fund-token` (route wallets only), `forward-conductor`, `pay-screening`, `pay-keeper` |
| 2 | `forward-creator`, `forward-creator-token`, `create` |
| 3 | `approve` (tokens only), `admit` |

Round 2 asks for the compliance permit first. If the round-1 payments need more confirmations, `next.action` is
`wait`. Broadcast the `create` before `next.expiresAt`, the permit's expiry.

## Confirm the broadcast

`POST /api/v1/evm/transfers/{transferId}/confirm-broadcast` with
`{ "transactions": [{ "id": "pay-screening", "hash": "0x…" }, …] }`.

Each hash is read from the chain and must be the prepared transaction: same sender, recipient, value and calldata
(fees and nonce may differ). A round advances once all of its transactions are mined. Sending the same hashes again is
safe. The response lists `accepted` and `pending` ids and the `next` step.

## Next steps

| `next.action` | Do this |
| - | - |
| `prepare` | `POST next.path` |
| `sign_and_broadcast` | Sign and broadcast `transactions`, then `POST next.then.path` with the hashes |
| `confirm` | Some transactions are not mined yet: `POST next.path` with the same hashes after `retryAfterSeconds` |
| `wait` | `POST next.then.path` after `retryAfterSeconds` |
| `done` | The route is funded: poll `GET next.poll.path` until `status` is `completed` |
| `recover` | The transfer failed: `POST next.path` to sweep your route wallets back |
| `none` | Nothing left to do: the transfer is `completed` (and its route wallets swept) or `refunded`, or, after `recover`, the sweeps need no confirmation |

## Get a transfer

`GET /api/v1/evm/transfers/{transferId}`. It returns:

* `transfer`, including `transfer.onChain` once the route exists: `state` (`created`, `funded`, `completed`,
  `aborted`), `hop`, `pathLength` and `deadline`, read from the chain.
* `prepared`: the stage, and every transaction with its hash.
* `next`.

| `status` | |
| - | - |
| `created` | Created. Round 1 in progress, or the permit not obtained yet. |
| `permitted` | Screened and permitted. The route may be created. |
| `live` | The route exists on chain (from round 2's `create`; `onChain.state` is `created` until round 3 funds it). |
| `completed` | Delivered to the destination. |
| `refunded` | The route expired and was refunded on chain to its refund address. |
| `failed` | Denied by screening, abandoned, or the permit expired before a route existed. |

## Recover

`POST /api/v1/evm/transfers/{transferId}/recover` with `{ "to"?: "0x…", "abandon"?: true }`. It returns unsigned
sweeps of every route wallet (never the payer) back to the payer or `to`: the token first, then the native coin less
its own gas. It is allowed once a transfer is `failed`, `live` or `completed`: after delivery, `next` sends you here
when you used route wallets. A transfer still in a round is
only swept with `abandon: true`, which marks it `failed`. Funds inside a route are never touched: an expired route
refunds to its refund address.

Each sweep has its own id (`recover-native-1`, `recover-token-1`, …). Broadcast them; there is nothing to confirm
(`next.action` is `none`). Sweeps are priced at today's fee. A
balance under twice a transfer's gas is left as dust, and on fee-market chains a little dust remains after a sweep.

## Rewards wallet

`PUT /api/v1/evm/rewards-wallet` with `{ "address": "0x…" }`, or `null` to stop. Transfers created afterwards pay
half of their protocol fee to it, on chain, at admission. Both `GET` and `PUT` return `{ "evmRewardsWallet": "0x…" | null }`.

## Errors

| Code | | Status |
| - | - | - |
| `MH_100` | Unsupported chain, or EVM chains not enabled in this environment | 400 |
| `MH_101` | Unsupported asset on this chain | 400 |
| `MH_102` | Amount below the asset's minimum (or not a whole number of base units) | 400 |
| `MH_103` | Hops (or waypoints, timing) out of range for this chain | 400 |
| `MH_104` | Chambers out of range (3–8) | 400 |
| `MH_105` | Invalid EVM address (payer, destination, route wallets…) | 400 |
| `MH_106` | EVM transfer not found | 404 |
| `MH_107` | The transfer is not at this step | 409 |
| `MH_108` | The compliance service refused the permit request (the message says why) | 400 |
| `MH_109` | Screening payment not accepted (`retryable: true`: not enough confirmations yet) | 402 |
| `MH_110` | Route denied by compliance screening | 403 |
| `MH_111` | The route does not match the permitted transfer | 409 |
| `MH_112` | Test keys can only use testnets | 403 |
| `MH_113` | Revenue share unavailable right now. Try again, or clear your rewards wallet to send without it | 503 |
| `MH_114` | Compliance screening unavailable, try again | 503 |
| `MH_115` | `externalId` already used by another EVM transfer | 409 |
| `MH_116` | Prepared transfers are not enabled on this server | 503 |
| `MH_117` | The broadcast transaction is not the prepared one | 409 |
| `MH_118` | A prepared transaction reverted on chain | 422 |
| `MH_119` | The compliance permit expired before the route was created | 409 |

## Rate limits

| Endpoint | Limit | Window |
| - | - | - |
| `POST /evm/transfers` | 10 req | 60s |
| `POST /evm/transfers/:id/prepare` | 30 req | 60s |
| `POST /evm/transfers/:id/confirm-broadcast` | 60 req | 60s |
| `POST /evm/transfers/:id/recover` | 10 req | 60s |
| `GET /chains`, `POST /evm/quote` | 30 req | 60s |
| `GET /evm/transfers`, `GET /evm/transfers/:id` | 60 req | 60s |
| `GET`/`PUT /evm/rewards-wallet` | 10 req | 60s |


# Hop Library
Source: https://dev-docs.multihopper.com/api-reference/hop-library

GET /api/v1/hop-library
The vetted wallets a custom route can use as hops

Lists the wallets a [custom route](/guides/custom-routes) can draw its hops from. They are exchanges,
DEX accounts, KOL wallets, smart contracts and active traders. This is the same library Easy Routes
use. Use a wallet by its address (`{ "wallet": "<address>" }`), or let the route draw one at random
from a bundle when the transfer is created (`{ "bundle": "cex" }`).

A hop wallet never signs anything. It receives the route's wrapped token for its wait, then the
program moves it on.

> [!NOTE]
>
> The library is not served on devnet: this endpoint and `bundle` hops return `MH_019` there. Build
> devnet routes from your own wallets.

## Query parameters

**category** `string`

Only wallets of this category: `cex`, `dex`, `famous`, `kol`, `contracts` or `other`.

**bundle** `string`

Only the wallets a `{ "bundle": ... }` hop draws from: `cex`, `dex`, `exchanges` (cex + dex), `kol`,
`contracts` or `mix` (every category).

**canEndRoute** `string`

`true`: only wallets that can be the **last** hop of a route paying several destinations (regular,
on-curve wallets). `false`: only those that cannot (program-derived addresses and programs, which
work as middle hops).

## Response

**wallets** `object[]`

Each wallet's `address`, `label`, `category` and `canEndRoute`.

**bundles** `object[]`

Each bundle's `id`, the `categories` it draws from, and how many wallets are `available` in it.

**categories** `string[]`

Every category.

```bash cURL theme={null}
curl "https://multihopper.com/api/v1/hop-library?bundle=cex&canEndRoute=true" \
  -H "x-api-key: mh_live_abc123..."
```

```json 200 theme={null}
{
  "wallets": [
    {
      "address": "64CuV85HHCydAwxQMoXwZ9HXoyw5qE65NkiJxCtuFErF",
      "label": "OKX Hot Wallet 10",
      "category": "cex",
      "canEndRoute": true
    }
  ],
  "bundles": [
    { "id": "cex", "categories": ["cex"], "available": 74 },
    { "id": "dex", "categories": ["dex"], "available": 61 },
    { "id": "exchanges", "categories": ["cex", "dex"], "available": 135 },
    { "id": "kol", "categories": ["kol"], "available": 100 },
    { "id": "contracts", "categories": ["contracts"], "available": 98 },
    { "id": "mix", "categories": ["cex", "dex", "famous", "kol", "contracts", "other"], "available": 598 }
  ],
  "categories": ["cex", "dex", "famous", "kol", "contracts", "other"]
}
```


# API Introduction
Source: https://dev-docs.multihopper.com/api-reference/introduction

Integrate with MultiHopper programmatically via the REST API

## Base URL

The API runs in two independent environments. Append `/api/v1` to the host for your environment:

| Environment | Base URL |
| - | - |
| Devnet (testing) | `https://devnet.multihopper.com/api/v1` |
| Production (mainnet) | `https://multihopper.com/api/v1` |

Use the **server dropdown** at the top of any endpoint page to switch the interactive examples
between them. See [Environments](/concepts/environments) for keys, clusters, and dashboards.

## Authentication

All API endpoints require an API key. Pass it via the `x-api-key` header or as a Bearer token.

```bash theme={null}
# Header authentication
x-api-key: mh_live_abc123...

# Or Bearer token
Authorization: Bearer mh_live_abc123...
```

API keys are prefixed to indicate mode:

| Prefix | Mode |
| - | - |
| `mh_test_` | Test mode — uses test accounting |
| `mh_live_` | Live mode — uses live accounting |

The Solana cluster (mainnet/devnet) depends on the environment the API is deployed against.

## Request format

Use JSON request bodies for `POST` requests and standard path/query parameters for `GET` and `DELETE` requests.

```
Content-Type: application/json
```

## Idempotency

All `POST` mutations require an `Idempotency-Key` header (8–64 characters, `[a-zA-Z0-9._-]`). Use a random UUID per request. Reusing a key with a different body returns `MH_071`.

```bash theme={null}
Idempotency-Key: a3f8c2e1-74b9-4d06-9832-15f0e7b3a129
```

| Code | Description | Status |
| - | - | - |
| `MH_070` | Idempotency-Key header missing or invalid | 400 |
| `MH_071` | Idempotency-Key reused with different request body | 409 |
| `MH_072` | Idempotency-Key request still in progress | 409 |

## Error codes

All errors include a structured `MH_XXX` code for programmatic handling.

### Authentication

| Code | Description | Status |
| - | - | - |
| `MH_001` | Invalid or missing API key | 401 |
| `MH_002` | API key revoked | 401 |
| `MH_003` | Integration suspended | 403 |
| `MH_004` | Rate limit exceeded | 429 |

### Validation

| Code | Description | Status |
| - | - | - |
| `MH_010` | Unsupported token mint or missing pricing context | 400 |
| `MH_011` | Invalid wallet address | 400 |
| `MH_012` | Amount below minimum | 400 |
| `MH_013` | Hops out of range (3–10) | 400 |
| `MH_014` | Arrival time below minimum for hop count | 400 |
| `MH_015` | Invalid external ID format | 400 |
| `MH_016` | Amount does not cover the fee (hop amount would be ≤ 0) | 400 |
| `MH_017` | Destinations cannot be paid: multi-destination unavailable for this token/cluster, or a share is below what a destination can receive after fees | 400 |
| `MH_018` | Invalid [custom route](/guides/custom-routes): the message lists every problem, each naming its `route.hops[i]` | 400 |
| `MH_019` | The [hop library](/api-reference/hop-library) is not available in this environment (devnet) | 400 |
| `MH_020` | The hop library cannot supply a `bundle` hop (no wallet of the bundle is left for this route) | 400 |
| `MH_021` | [Route template](/api-reference/route-templates) not found in your integration | 404 |
| `MH_022` | A route template with this name already exists in your integration | 409 |
| `MH_023` | Route template limit reached (100 per integration) | 400 |

### Transfer lifecycle

| Code | Description | Status |
| - | - | - |
| `MH_030` | Transfer not found | 404 |
| `MH_031` | Route creation failed | 500 |
| `MH_032` | Funding not completed within timeout | 408 |
| `MH_033` | Transfer already exists (duplicate `externalId`) | 409 |
| `MH_034` | Transfer expired | 410 |
| `MH_035` | Transfer not in a state that allows this operation (e.g. `/prepare` on a finished transfer) | 409 |
| `MH_036` | Broadcast signature not found on chain | 404 |
| `MH_037` | Broadcast transaction failed on chain | 422 |
| `MH_038` | Broadcast transaction did not invoke the MultiHopper program | 422 |
| `MH_039` | Keeper funding signature required but not provided | 400 |
| `MH_040` | Quote stale: the on-chain fee tier shifted since the quote — create a new transfer | 409 |
| `MH_041` | Destinations not yet bound on chain — broadcast `dispersionInitTxs`, then confirm again | 409 |

### Webhooks

| Code | Description | Status |
| - | - | - |
| `MH_050` | Webhook URL unreachable | 400 |
| `MH_051` | Max webhook endpoints reached | 400 |

### Recovery

| Code | Description | Status |
| - | - | - |
| `MH_080` | Recovery action not allowed in current transfer phase | 409 |
| `MH_081` | Nothing to rescue — no rescuable accounts found | 409 |
| `MH_082` | Nothing to reclaim — no reclaimable rent found | 409 |
| `MH_083` | Provided rescue signatures do not match the prepared bundle | 400 |

### Reward claims

| Code | Description | Status |
| - | - | - |
| `MH_060` | Below minimum claim threshold | 400 |
| `MH_061` | Rewards wallet not set | 400 |

### Internal

| Code | Description | Status |
| - | - | - |
| `MH_090` | Internal server error | 500 |
| `MH_091` | Service temporarily unavailable | 503 |

### EVM chains

`MH_100`–`MH_119` come from the [EVM endpoints](/api-reference/evm#errors) (`/chains`, `/evm/*`).

## Rate limits

Rate limits are enforced per API key, per endpoint. When exceeded, the API returns `MH_004` with a `Retry-After` header.

| Endpoint | Limit | Window |
| - | - | - |
| `POST /transfers` | 10 req | 60s |
| `POST /transfers/:id/funding/refresh` | 10 req | 60s |
| `POST /transfers/:id/funding/confirm` | 10 req | 60s |
| `POST /transfers/estimate` | 30 req | 60s |
| `GET /transfers/:id` | 60 req | 60s |
| `GET /transfers` | 60 req | 60s |
| `POST /webhooks` | 30 req | 60s |
| `GET /webhooks` | 30 req | 60s |
| `DELETE /webhooks/:id` | 30 req | 60s |
| `GET /usage` | 30 req | 60s |
| `GET /hop-library` | 30 req | 60s |
| `GET /route-templates`, `GET /route-templates/:id` | 60 req | 60s |
| `POST /route-templates`, `PATCH` / `DELETE /route-templates/:id` | 30 req | 60s |
| EVM endpoints (`/chains`, `/evm/*`) | see [EVM chains](/api-reference/evm#rate-limits) | |

## Pricing

Pricing tiers are determined by the USD equivalent of the transfer at quote time. For native SOL, the backend resolves USD value from CoinGecko spot pricing. The percent fee is split 50/50 between you (the integrator) and the platform; the per-hop charge goes entirely to the platform.

> [card] [Estimate fees](/api-reference/transfers/estimate)
>
> Check costs before creating a transfer.

> [card] [Create transfer](/api-reference/transfers/create)
>
> Create a transfer and receive funding transactions.

> [card] [Webhooks](/api-reference/webhooks/create)
>
> Receive real-time transfer lifecycle events.

> [card] [Usage](/api-reference/usage)
>
> View usage and fee summaries for your integration.


# Route Templates
Source: https://dev-docs.multihopper.com/api-reference/route-templates

Save a custom route under a name and reuse it

A route template is a [custom route](/guides/custom-routes) saved under a name. Its `route.hops` can be
reused with `routeTemplateId` on [create](/api-reference/transfers/create) and
[estimate](/api-reference/transfers/estimate), in place of `route`. Templates are private to your
integration.

* **Transfers copy the hops.** Editing or deleting a template never changes a transfer already
  created from it.
* **Bundle hops are drawn again for each transfer**, so two transfers from one template can pass
  through different library wallets.
* **A template works one way or both.** The rules differ for one recipient and for several
  destinations (see [Rules](/guides/custom-routes#rules)). A template is saved if it works at least one
  way. `usableFor` says which, and `problems` says why not. Both are checked again on every read.
* Up to **100 templates** per integration. Names are unique within your integration.

`POST`, `PATCH` and `DELETE` require an `Idempotency-Key` header, like every mutation.

## Endpoints

| Method | Path | |
| - | - | - |
| `POST` | `/api/v1/route-templates` | Save a template: `{ name, description?, route: { hops } }` |
| `GET` | `/api/v1/route-templates` | List your templates, by name. `?name=` finds one by its exact name |
| `GET` | `/api/v1/route-templates/{templateId}` | Get one |
| `PATCH` | `/api/v1/route-templates/{templateId}` | Change its `name`, `description` or `route` (send at least one) |
| `DELETE` | `/api/v1/route-templates/{templateId}` | Delete it |

## Request body (POST)

**name** `string` *required*

1–64 characters: letters, digits, spaces, `.`, `_` or `-`, starting with a letter or digit. Unique
in your integration (`MH_022`).

**description** `string | null`

Up to 500 characters, for example what the route is for.

**route** `object` *required*

`{ "hops": [...] }`, exactly as on [create](/api-reference/transfers/create): each hop
`{ "wallet", "waitSeconds" }` or `{ "bundle", "waitSeconds" }`.

## Response

**id** `integer`

Pass it as `routeTemplateId`.

**name** `string`

**description** `string | null`

**route** `object`

`{ hops }` as saved, bundles unresolved.

**arrivalSeconds** `integer`

How long the route takes: the sum of its waits.

**usableFor** `object`

`{ recipientWallet: boolean, destinations: boolean }`.

**problems** `object`

For each way the template cannot be used, the `MH_018` messages it would get. `{}` when both work.

**createdAt** `string`

**updatedAt** `string`

## Errors

| Code | When |
| - | - |
| `MH_018` | The hops make a route neither way. The message lists the problems, marking those that apply to only one way. |
| `MH_021` | Your integration has no template with this id (404). Also returned by create and estimate for an unknown `routeTemplateId`. |
| `MH_022` | The name is taken in your integration (409). |
| `MH_023` | Your integration already has 100 templates. |

```bash Save theme={null}
curl -X POST https://multihopper.com/api/v1/route-templates \
  -H "x-api-key: $MH_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{ "name": "exchange-hop",
        "description": "Through one exchange and one KOL wallet",
        "route": { "hops": [
          { "bundle": "cex", "waitSeconds": 120 },
          { "wallet": "DQTf1yf1YM4B48PqJyQ53SEWGDM6ib4YBV7P3wm2MCxj", "waitSeconds": 300 },
          { "bundle": "kol", "waitSeconds": 600 } ] } }'
```

```bash Use theme={null}
curl -X POST https://multihopper.com/api/v1/transfers \
  -H "x-api-key: $MH_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{ "tokenMint": "So11111111111111111111111111111111111111112",
        "amountRaw": "1000000000", "amountTokens": "1", "tokenDecimals": 9,
        "sourceOwner": "<your wallet>",
        "recipientWallet": "7pBqizvE8vQZ29F49NWSu9cho3s7M9SqJyNN1UoQyQ2u",
        "routeTemplateId": 5 }'
```

```json 200 theme={null}
{
  "id": 5,
  "name": "exchange-hop",
  "description": "Through one exchange and one KOL wallet",
  "route": {
    "hops": [
      { "bundle": "cex", "waitSeconds": 120 },
      { "wallet": "DQTf1yf1YM4B48PqJyQ53SEWGDM6ib4YBV7P3wm2MCxj", "waitSeconds": 300 },
      { "bundle": "kol", "waitSeconds": 600 }
    ]
  },
  "arrivalSeconds": 1020,
  "usableFor": { "recipientWallet": true, "destinations": true },
  "problems": {},
  "createdAt": "2026-10-21T09:00:00.000Z",
  "updatedAt": "2026-10-21T09:00:00.000Z"
}
```


# Confirm Broadcast
Source: https://dev-docs.multihopper.com/api-reference/transfers/confirm-broadcast

POST /api/v1/transfers/{transferId}/confirm-broadcast
Report Solana transaction signatures after broadcasting prepared transactions

After signing and broadcasting the prepared transactions to Solana, call this endpoint to record the signatures. Once the full bundle is recorded the transfer advances to `processing` and the keeper network takes over.

This endpoint is **resumable** and **called twice** in the normal flow:

1. **Immediately after `keeperFundingTx`** — call with just `keeperFundingSignature` and an empty `routeInitSignatures: []`. This records the funding right away. (If your client crashes before this call, nothing is lost: the next `/prepare` or `confirm-broadcast` finds the landed funding on chain and never asks for a second one.)
2. **After all remaining transactions** — call with `routeInitSignatures`, `orchestratorInitSignature`, `sessionInitSignatures` and, for a [multi-destination](/guides/multi-destination) transfer, `dispersionInitSignatures`.

> [!WARNING]
>
> **Only make the final call once every transaction has actually confirmed on-chain.** This
> endpoint advances the transfer only if it can verify that the route, the orchestrator config,
> and **all** step PDAs already exist on-chain. If you report signatures for transactions that
> haven't landed yet (e.g. you broadcast lazily or out of order, or a tx silently dropped), the
> transfer stays at its pre-broadcast state, the keeper never picks it up, and the route stalls
> with no error. Broadcast in order — `keeperFundingTx` → `routeInitTxs` → `orchestratorInitTx`
> → `sessionInitTxs` → `dispersionInitTxs` — wait for confirmations, then call this endpoint. If a transfer appears
> stuck, re-call [`/prepare`](/api-reference/transfers/prepare) to see which groups are still
> missing (non-`null` fields), rebroadcast them, then confirm again.

## Path parameters

**transferId** `integer` *required*

The internal transfer ID.

## Request body

**routeInitSignatures** `array` *required*

Base58 signatures for each `routeInitTxs` entry. Pass an empty array `[]` on the intermediate call (after keeper funding only).

**keeperFundingSignature** `string`

Base58 signature for `keeperFundingTx`. **Required** whenever `/prepare` emitted a `keeperFundingTx`, unless that funding already landed on chain (it is then found and recorded for you). Omitting it when no funding landed returns `MH_039`.

**orchestratorInitSignature** `string`

Base58 signature for `orchestratorInitTx`. Omit when that field was `null`.

**sessionInitSignatures** `array`

Base58 signatures for each `sessionInitTxs` entry. Omit when empty.

**dispersionInitSignatures** `array`

Multi-destination transfers: base58 signatures for each `dispersionInitTxs` entry, in order.

> [!WARNING]
>
> For a multi-destination transfer this endpoint checks the chain, not the signatures you send. It
> won't start the transfer until the payout orchestrator, every destination step and the route's
> exit binding exist on chain. Until then it returns **`MH_041`** and changes nothing. Broadcast
> whatever `/prepare` still returns, then call again.

## Response

**transfer** `object`

Updated transfer object. `status` becomes `processing` once the full bundle is recorded.

```bash cURL — intermediate call (after keeperFundingTx only) theme={null}
curl -X POST /api/v1/transfers/42/confirm-broadcast \
  -H "x-api-key: mh_live_abc123..." \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{
    "routeInitSignatures": [],
    "keeperFundingSignature": "7hGpRt4bJm2Kx9Nv5aZqYe3uLk8dQ1P..."
  }'
```

```bash cURL — final call (after all remaining txs) theme={null}
curl -X POST /api/v1/transfers/42/confirm-broadcast \
  -H "x-api-key: mh_live_abc123..." \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{
    "routeInitSignatures": ["4mGxFn7mN1KqQe6a..."],
    "orchestratorInitSignature": "2qYzLf1xJx4oRz9M...",
    "sessionInitSignatures": ["9rTpWx2aKm3Nv8Qz..."],
    "keeperFundingSignature": "7hGpRt4bJm2Kx9Nv..."
  }'
```

```json 200 theme={null}
{
  "transfer": {
    "id": 42,
    "status": "processing"
  }
}
```

```json 400 theme={null}
{
  "error": {
    "code": "MH_039",
    "message": "keeperFundingSignature is required"
  }
}
```

```json 409 (MH_041) theme={null}
{
  "error": {
    "code": "MH_041",
    "message": "Destinations not yet bound on chain: broadcast preparedTxs.dispersionInitTxs, then confirm again: orchestrator=true steps=2/2 routeExit=false"
  }
}
```

```json 409 theme={null}
{
  "error": {
    "code": "MH_035",
    "message": "Transfer not in a state that allows this operation"
  }
}
```


# Create Transfer
Source: https://dev-docs.multihopper.com/api-reference/transfers/create

POST /api/v1/transfers
Create a new transfer quote

Creates a new transfer in `quote` status with locked-in pricing: the fee tier, the fees and the exact on-chain hop amount (see [Pricing & revenue share](/concepts/pricing)). Call `/prepare` next to get the unsigned transactions.

Pay one wallet with `recipientWallet`, or up to 20 with `destinations` ([multi-destination](/guides/multi-destination)). Send exactly one of the two.

Idempotent via `externalId` — the same `externalId` returns the existing transfer rather than creating a duplicate.

> [!NOTE]
>
> On compliance-enabled networks the route is screened automatically after deployment, and a
> **screening fee of 0.002 SOL per screened wallet** is charged at deploy. `/estimate` quotes it.
> You don't take any action to pass screening —
> see [Compliance & screening](/concepts/compliance) for the lifecycle, funding impact, and what
> happens if a wallet is flagged.

## Request body

**tokenMint** `string` *required*

The Solana mint address of the token to transfer.

**amountRaw** `string` *required*

Raw token amount as a string (e.g. `"1000000000"` for 1 SOL).

**amountTokens** `string` *required*

Human-readable token amount (e.g. `"1.0"`).

**sourceOwner** `string` *required*

Solana public key of the wallet that will sign and pay for the deployment transactions.

**recipientWallet** `string`

Solana public key of the final recipient. Provide exactly one of `recipientWallet` or `destinations`.

**destinations** `array`

Pay several wallets from one route: `[{ "wallet": "...", "amountRaw": "..." }]`, 1–20 entries.
Each `amountRaw` is that destination's **share of the transfer's `amountRaw`**. Shares must sum to it
exactly, and wallets must be distinct. Each destination receives its share of the post-fee hop
amount. See [Multi-destination transfers](/guides/multi-destination).

**tokenDecimals** `integer` (default: 6)

Decimal precision of the token (0–18).

**tokenSymbol** `string`

Token symbol (e.g. `"SOL"`). Optional, used for display purposes.

**hops** `integer`

Number of intermediate abstraction hops (3–10). Defaults to the integration setting. Not with `route`.

**arrivalSeconds** `integer`

Seconds from now until delivery: 60 to 2,592,000 (30 days). Not with `route`, which sets its own timing.

**route** `object`

A [custom route](/guides/custom-routes): `{ "hops": [...] }`, each hop either a wallet you name,
`{ "wallet": "<address>", "waitSeconds": 120 }`, or a draw from the
[hop library](/api-reference/hop-library), `{ "bundle": "cex", "waitSeconds": 300 }`.
`waitSeconds` (20 to 2,592,000) is how long the funds stay in that hop. To one recipient the route
ends on the recipient, added as the last hop. Not with `hops` or `arrivalSeconds`: the route sets
both. Every rule violation comes back at once as `MH_018`.

**routeTemplateId** `integer`

Use a saved [route template](/api-reference/route-templates) as `route`. Its hops are copied onto the
transfer, so later edits to the template do not change it, and bundle hops are drawn for this
transfer. Not with `route`, `hops` or `arrivalSeconds`. `MH_021` if your integration has no such
template.

**externalId** `string`

Your own identifier for idempotency (e.g. `"order_12345"`). Alphanumeric, `.`, `_`, `-` only.

**tokenPriceUsd** `number`

Fallback USD price, used only when the on-chain pool price can't be read.

## Response

**id** `integer`

Internal transfer ID.

**externalId** `string`

Your external ID, if provided.

**supportBundleId** `string`

Human-readable support reference (e.g. `"MH-acme-42"`).

**tokenMint** `string`

Mint address of the token being transferred.

**amountRaw** `string`

Transfer amount in base units.

**amountTokens** `string`

Human-readable token amount.

**sourceOwner** `string`

Solana public key of the signing wallet.

**recipientWallet** `string | null`

Final recipient; `null` for a multi-destination transfer.

**destinationCount** `integer | null`

Number of destinations, or `null`.

**destinations** `array | null`

Per destination: `wallet`, `amountRaw` (what it receives), `status` (`pending`/`paid`), `payoutSignature`, `paidAt`.

**recipientReceivesRaw** `string`

What the recipient, or all destinations together, receives: the on-chain hop amount.

**fundingStrategy** `string`

Internal funding strategy (e.g. `"direct_orchestration"`).

**hops** `integer`

Number of abstraction hops.

**arrivalSeconds** `integer`

Target arrival time in seconds.

**pricingTier** `string`

Pricing tier applied.

**percentFeeBps** `integer`

Percentage fee in basis points.

**percentFeeRaw** `string`

Percent fee in token base units.

**flatFeeLamportsPerHop** `integer`

The tier's per-hop charge.

**totalFlatFeeLamports** `integer`

Total per-hop + per-route charge in lamports.

**status** `string`

Transfer status. Initially `quote`.

**isTest** `boolean`

Whether created with a test-mode API key.

**quotedAt** `string`

ISO 8601 timestamp when pricing was quoted.

**expiresAt** `string`

ISO 8601 timestamp after which the transfer expires if not funded.

**createdAt** `string`

ISO 8601 creation timestamp.

**route** `object`

`{ hops: [{ index, address, label, category, scheduledAt, executedAt, txSignature }] }`: the route's
hops on chain, in order, with any library draws filled in. `label` and `category` are set for hop
library wallets, `null` otherwise. Absent if the hops could not be read.

```bash cURL theme={null}
curl -X POST /api/v1/transfers \
  -H "x-api-key: mh_live_abc123..." \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{
    "tokenMint": "So11111111111111111111111111111111111111112",
    "amountRaw": "1000000000",
    "amountTokens": "1.0",
    "tokenDecimals": 9,
    "tokenSymbol": "SOL",
    "sourceOwner": "Abc123...",
    "recipientWallet": "Def456...",
    "hops": 3,
    "arrivalSeconds": 300,
    "externalId": "order_12345"
  }'
```

```json 200 theme={null}
{
  "id": 42,
  "externalId": "order_12345",
  "supportBundleId": "MH-acme-42",
  "tokenMint": "So111...112",
  "amountRaw": "1000000000",
  "amountTokens": "1.0",
  "sourceOwner": "Abc123...",
  "recipientWallet": "Def456...",
  "fundingStrategy": "direct_orchestration",
  "hops": 3,
  "arrivalSeconds": 300,
  "pricingTier": "tier_2",
  "percentFeeBps": 50,
  "percentFeeRaw": "4969527",
  "flatFeeLamportsPerHop": 375000,
  "totalFlatFeeLamports": 1125000,
  "recipientReceivesRaw": "993905472",
  "status": "quote",
  "isTest": false,
  "quotedAt": "2025-01-15T10:30:00.000Z",
  "expiresAt": "2025-01-15T11:00:00.000Z",
  "createdAt": "2025-01-15T10:30:00.000Z"
}
```

```json 400 theme={null}
{
  "error": {
    "code": "MH_017",
    "message": "SOL destination(s) 3Udg… (497512) would receive less than the 890880-lamport rent-exempt minimum after fees. Increase their share."
  }
}
```

```json 409 theme={null}
{
  "error": {
    "code": "MH_033",
    "message": "Transfer already exists for externalId 'order_12345'"
  }
}
```


# Estimate Fees
Source: https://dev-docs.multihopper.com/api-reference/transfers/estimate

POST /api/v1/transfers/estimate
Estimate fees for a potential transfer without creating one

Use this endpoint to show users expected costs before they confirm a transfer. It quotes exactly
what the program will charge: the tier comes from the on-chain fee schedule and the Raydium pool price
the program reads, applied to the post-fee hop amount. See [Pricing & revenue share](/concepts/pricing).

> [!NOTE]
>
> **The estimate includes the compliance screening fee.** On networks where the compliance gate is
> enabled (mainnet today), `/prepare` collects 0.002 SOL for each wallet the route screens. The
> estimate returns that amount as `sol.breakdown.screeningFeeLamports`, and it is already counted in
> `requiredSolUpFrontLamports`. Pass the transfer's `arrivalSeconds` so payouts that run late, and are
> screened again, are priced too. It is not refunded. See [Compliance & screening](/concepts/compliance).

## Request body

**tokenMint** `string` *required*

The Solana mint address of the token to transfer.

**amountRaw** `string` *required*

Raw token amount as a string (e.g. `"1000000000"` for 1 SOL).

**tokenDecimals** `integer` (default: 6)

Decimal precision of the token. Defaults to 6.

**hops** `integer` (default: 7)

Number of intermediate abstraction hops. Range: 3–10. Defaults to your integration setting (7). Not with `route`.

**destinationCount** `integer`

Price a [multi-destination](/guides/multi-destination) transfer to this many destinations (1–20).
Adds the payout accounts' rent and transactions to `sol`.

**arrivalSeconds** `integer`

The `arrivalSeconds` you will create the transfer with (60 to 2,592,000, i.e. 30 days). It prices
the screening of payouts that run more than about 6 hours after the route starts, which are
screened again. Omitted, the estimate assumes they run within that window. Not with `route`.

**route** `object`

Price, and check, a [custom route](/guides/custom-routes): the same `route` you will send to create.
Every rule that does not need the sender's, recipient's or destinations' addresses is checked here,
so this is a free dry run (`MH_018` lists every problem at once). Add `destinationCount` for a route
paying several destinations.

**routeTemplateId** `integer`

Price, and check, a saved [route template](/api-reference/route-templates) as if its hops were sent
as `route`. Not with `route`.

**tokenPriceUsd** `number`

Fallback USD price, used **only** when the on-chain pool price can't be read (`priceSource` tells
you which was used). The chain never uses it.

## Response

**tier** `string`

Fee tier the chain will apply (e.g. `"tier_2"`).

**tierIndex** `integer`

Index into the on-chain fee schedule.

**percentFeeBps** `integer`

Percent fee in basis points.

**percentFeeRaw** `string`

`floor(hopAmountRaw × percentFeeBps / 10000)`, in token base units.

**flatFeeLamportsPerHop** `integer`

The tier's per-hop charge, in lamports.

**flatFeeLamportsPerRoute** `integer`

The tier's once-per-route charge, in lamports.

**totalFlatFeeLamports** `integer`

`flatFeeLamportsPerRoute + flatFeeLamportsPerHop × hops`.

**integratorPercentShare** `string`

Your half of the percent fee, paid to your rewards wallet on chain.

**integratorFlatShare** `integer`

Always `0`: the per-hop charge is not shared with integrators.

**hopAmountRaw** `string`

What the recipient (or all destinations together) receives.

**usdEquivalent** `number`

USD value of `amountRaw`, for display.

**usdValueMicros** `string`

The program's USD value of the hop amount (× 10⁶): what selects the tier.

**priceSource** `string`

`onchain_pool` (exact), or `override` / `oracle` (estimate; re-checked at `/prepare`).

**cappedAtTierBoundary** `boolean`

`true` when the hop was capped at a tier boundary; the wallet spends slightly less than `amountRaw`.

**tokens** `object`

`amountRaw`, `feeRaw`, `netDeliveredRaw` (= `hopAmountRaw`), `decimals`.

**sol** `object`

`requiredSolUpFrontLamports`, `minTransferAmountLamports`, `breakdown` (incl. `dispersionRentLamports`), `refundableLamports`, `netCostLamports`.

**route** `object`

With `route` only: `hopCount` (hops on chain, the recipient included) and `arrivalSeconds` (the sum of the waits).

**isTestMode** `boolean`

Whether this estimate was made with a test-mode API key.

```bash cURL theme={null}
curl -X POST /api/v1/transfers/estimate \
  -H "x-api-key: mh_live_abc123..." \
  -H "Content-Type: application/json" \
  -d '{
    "tokenMint": "So11111111111111111111111111111111111111112",
    "amountRaw": "1000000000",
    "tokenDecimals": 9,
    "hops": 3
  }'
```

```json 200 (devnet, SOL at $120) theme={null}
{
  "tier": "tier_2",
  "tierIndex": 2,
  "percentFeeBps": 50,
  "percentFeeRaw": "4969527",
  "flatFeeLamportsPerHop": 375000,
  "flatFeeLamportsPerRoute": 0,
  "totalFlatFeeLamports": 1125000,
  "integratorPercentShare": "2484763",
  "integratorFlatShare": 0,
  "usdEquivalent": 120,
  "usdValueMicros": "119268656",
  "priceSource": "onchain_pool",
  "hopAmountRaw": "993905472",
  "cappedAtTierBoundary": false,
  "destinationCount": null,
  "isTestMode": false,
  "tokens": { "amountRaw": "1000000000", "feeRaw": "4969527", "netDeliveredRaw": "993905472", "decimals": 9 },
  "sol": {
    "requiredSolUpFrontLamports": 1048210313,
    "minTransferAmountLamports": 2039280,
    "breakdown": {
      "routeInitRentLamports": 15407640,
      "orchestratorRentLamports": 13655040,
      "ataRentLamports": 2428240,
      "transactionFeesLamports": 45000,
      "priorityFeesLamports": 0,
      "protocolFlatFeeLamports": 1125000,
      "screeningFeeLamports": 0,
      "dispersionRentLamports": 0
    },
    "refundableLamports": 16083280,
    "netCostLamports": 1032127033
  }
}
```


# Get Transfer
Source: https://dev-docs.multihopper.com/api-reference/transfers/get

GET /api/v1/transfers/{transferId}
Retrieve a transfer by its internal ID or external ID

Retrieve a transfer by its internal ID. Returns the extended transfer object including `phase`, `progress`, `recovery`, and `signatures`.

A companion endpoint at `GET /api/v1/transfers/by-external/{externalId}` returns the same response shape using your external ID.

## Path parameters

**transferId** `integer` *required*

The internal transfer ID.

## Response

**id** `integer`

Transfer ID.

**status** `string`

Transfer status: `quote` | `awaiting_signature` | `processing` | `active` | `completed` | `failed` | `expired` | `refunded`.
A [multi-destination](/guides/multi-destination) transfer stays `active` after its last hop until
every destination has been paid; `completed` means everyone was paid.

**destinations** `array | null`

Multi-destination transfers: `[{ wallet, amountRaw, status, payoutSignature, paidAt }]`, where
`status` is `pending` or `paid` and `payoutSignature` is the transaction that paid it. `null` for a
single recipient.

**route** `object`

`{ hops: [{ index, address, label, category, scheduledAt, executedAt, txSignature }] }`: the route's
hops on chain, in order. `executedAt` and `txSignature` fill in as each hop runs. `label` and
`category` are set for [hop library](/api-reference/hop-library) wallets. Absent if the hops could
not be read.

**phase** `string`

Finer-grained execution phase derived from on-chain state: `quoted` | `deploying` | `executing` | `settled` | `failed` | `recoverable` | `rescued` | `reclaimed` | `expired`

**progress** `object`

**progress fields**

**progress.hopsCompleted** `integer`

Number of hops that have executed.

**progress.hopsTotal** `integer`

Total number of hops in the route.

**lastError** `object | null`

Last error recorded for this transfer, if any.

**lastError fields**

**lastError.code** `string`

Structured error code (e.g. `MH_037`).

**lastError.message** `string`

Human-readable error message.

**lastError.at** `string`

ISO 8601 timestamp of when the error occurred.

**recovery** `object | null`

Recovery options. Only populated when `phase` is `recoverable`, `settled`, `rescued`, or `reclaimed`.

**recovery fields**

**recovery.canRescue** `boolean`

Whether locked funds can be rescued via `/rescue/prepare`.

**recovery.rescuableLamports** `integer`

Total lamports recoverable.

**recovery.rescuableAccounts** `array`

Accounts with locked funds: `[{ kind, lamports }]`

**recovery.canReclaimRent** `boolean`

Whether closed step account rent can be reclaimed.

**recovery.reclaimableLamports** `integer`

Total reclaimable rent in lamports.

**signatures** `object`

On-chain transaction signatures recorded for this transfer.

**signatures fields**

**signatures.routeInit** `array`

Route initialization transaction hashes.

**signatures.sessionInit** `array`

Session initialization transaction hashes.

**signatures.hops** `array`

Hop execution transaction hashes.

```bash cURL — by internal ID theme={null}
curl /api/v1/transfers/42 \
  -H "x-api-key: mh_live_abc123..."
```

```bash cURL — by external ID theme={null}
curl /api/v1/transfers/by-external/order_12345 \
  -H "x-api-key: mh_live_abc123..."
```

```json 200 theme={null}
{
  "id": 42,
  "externalId": "order_12345",
  "status": "processing",
  "phase": "executing",
  "progress": { "hopsCompleted": 3, "hopsTotal": 7 },
  "lastError": null,
  "recovery": null,
  "signatures": {
    "routeInit": ["4mGxFn7m..."],
    "sessionInit": [],
    "hops": ["9rTpWx2a...", "7kLmQv4b..."]
  }
}
```

```json 404 theme={null}
{
  "error": {
    "code": "MH_030",
    "message": "Transfer not found"
  }
}
```


# List Transfers
Source: https://dev-docs.multihopper.com/api-reference/transfers/list

GET /api/v1/transfers
List transfers with pagination and optional filters

## Query parameters

**status** `string`

Filter by transfer status (e.g. `completed`, `processing`, `failed`).

**fromDate** `string`

ISO 8601 start date filter (e.g. `2025-01-01T00:00:00.000Z`).

**toDate** `string`

ISO 8601 end date filter.

**externalId** `string`

Filter by your external ID.

**supportBundleId** `string`

Filter by support bundle ID.

**limit** `integer` (default: 50)

Number of results to return.

**offset** `integer` (default: 0)

Pagination offset.

## Response

**items** `array`

Array of transfer objects.

**pagination** `object`

**pagination fields**

**pagination.total** `integer`

Total number of matching transfers.

**pagination.limit** `integer`

Page size used.

**pagination.offset** `integer`

Current offset.

```bash cURL theme={null}
curl "/api/v1/transfers?status=completed&fromDate=2025-01-01T00:00:00.000Z&limit=50" \
  -H "x-api-key: mh_live_abc123..."
```

```json 200 theme={null}
{
  "items": [
    {
      "id": 42,
      "externalId": "order_12345",
      "status": "completed",
      "phase": "settled",
      "progress": { "hopsCompleted": 7, "hopsTotal": 7 }
    }
  ],
  "pagination": {
    "total": 142,
    "limit": 50,
    "offset": 0
  }
}
```


# Prepare Transactions
Source: https://dev-docs.multihopper.com/api-reference/transfers/prepare

POST /api/v1/transfers/{transferId}/prepare
Build the unsigned transaction bundle for a transfer

Probes on-chain state and returns the full bundle of unsigned Solana transactions that `sourceOwner` must sign and broadcast to deploy the transfer.

This endpoint is **resumable** — re-call it after a partial broadcast to get a fresh blockhash and drop any groups already confirmed on-chain (`null` fields are already on chain, skip them).

> [!NOTE]
>
> On compliance-enabled networks (mainnet) the orchestrator-init transaction includes the
> **screening fee**: 0.002 SOL for each wallet the route screens. It is part of `/estimate`
> (`sol.breakdown.screeningFeeLamports`, counted in `requiredSolUpFrontLamports`). Ensure the
> `sourceOwner` wallet holds `requiredSolUpFrontLamports` plus the transfer amount before signing.
> The fee pays for the screen and is **not refunded**, whether the route is clean or flagged. See
> [Compliance & screening](/concepts/compliance).

Before building anything, `/prepare` re-checks the quoted fee tier against the pool price the program
will read. If the price has crossed a tier boundary since the quote, it returns **`MH_040`**: create a
new transfer to re-quote. See [Pricing & revenue share](/concepts/pricing).

A transfer that is already `completed`, `refunded` or `expired` has nothing left to prepare:
`/prepare` returns **`MH_035`** (409) and no transactions, so a finished transfer can never be funded
twice.

## Path parameters

**transferId** `integer` *required*

The internal transfer ID.

## Response

**transfer** `object`

Current transfer state.

**preparedTxs** `object`

Bundle of unsigned transactions to sign and broadcast.

**preparedTxs fields**

**preparedTxs.keeperFundingTx** `string | null`

**Broadcast FIRST.** Base64 VersionedTransaction that transfers SOL to the assigned keeper. `null` if keeper is already funded.
If your client broadcast it but crashed before `confirm-broadcast`, just call `/prepare` again:
the landed funding is found on chain and recorded, and you are not asked to pay it twice.

**preparedTxs.routeInitTxs** `array`

Array of `{ base64 }` VersionedTransactions to initialize the on-chain route. Empty if route is already deployed.

**preparedTxs.orchestratorInitTx** `string | null`

Base64 legacy Transaction to initialize the orchestrator config PDA. `null` if already initialized.

**preparedTxs.sessionInitTxs** `array`

Array of base64 VersionedTransactions to initialize step state PDAs. Entries for already-initialized steps are omitted.

**preparedTxs.dispersionInitTxs** `array`

[Multi-destination](/guides/multi-destination) transfers only (always `[]` otherwise). Base64
VersionedTransactions that set up the payout orchestrator, one committed step per destination,
and the route's exit binding. Signed by `sourceOwner` only. Broadcast **after** `routeInitTxs`,
in order. Pieces already on chain are omitted.

**preparedTxs.recentBlockhash** `string`

Blockhash used to build these transactions. Sign and broadcast before this expires (\~60s).

**preparedTxs.lastValidBlockHeight** `integer`

Last block height at which these transactions are valid.

**preparedTxs.resume** `object`

Snapshot of on-chain state used to build the bundle.

**resume fields**

**resume.routeAlreadyDeployed** `boolean`

**resume.existingHopCount** `integer`

**resume.totalHops** `integer`

**resume.orchestratorAlreadyInitialized** `boolean`

**resume.completedStepIndices** `array`

Indices of step PDAs already on-chain.

**resume.totalSteps** `integer`

**resume.keeperAlreadyFunded** `boolean`

**resume.dispersion** `object | null`

Multi-destination only: `totalDestinations`, `orchestratorInitialized`, `stepsInitialized`, `routeExitBound`.

**resume.nothingToDo** `boolean`

`true` if all groups are null/empty — no signing needed.

```bash cURL theme={null}
curl -X POST /api/v1/transfers/42/prepare \
  -H "x-api-key: mh_live_abc123..." \
  -H "Idempotency-Key: $(uuidgen)"
```

```json 200 theme={null}
{
  "transfer": { "id": 42, "status": "awaiting_signature" },
  "preparedTxs": {
    "keeperFundingTx": "AQAAAAAAAA...",
    "routeInitTxs": [{ "base64": "AQAAAAAAAA..." }],
    "orchestratorInitTx": null,
    "sessionInitTxs": ["AQAAAAAAAA...", "AQAAAAAAAA..."],
    "dispersionInitTxs": [],
    "recentBlockhash": "BpFi8bTNRuLbUnrq7q1N1M...",
    "lastValidBlockHeight": 289043200,
    "resume": {
      "routeAlreadyDeployed": false,
      "existingHopCount": 0,
      "totalHops": 7,
      "orchestratorAlreadyInitialized": true,
      "completedStepIndices": [],
      "totalSteps": 7,
      "keeperAlreadyFunded": false,
      "dispersion": null,
      "nothingToDo": false
    }
  }
}
```

```json 409 theme={null}
{
  "error": {
    "code": "MH_035",
    "message": "Transfer not in a state that allows this operation — Transfer is completed; there is nothing left to prepare"
  }
}
```

```json 409 theme={null}
{
  "error": {
    "code": "MH_040",
    "message": "Tier shifted: quote=50bps/1125000flat, on-chain now=50bps/1875000flat (tier 3, usd_micros=163012500)"
  }
}
```


# Usage
Source: https://dev-docs.multihopper.com/api-reference/usage

GET /api/v1/usage
Get usage and fee summary for your integration

Your revenue share is paid atomically on chain inside every route creation, so everything reported
here is already in your rewards wallet — there is nothing to claim. See [Pricing & revenue share](/concepts/pricing).

## Query parameters

**fromDate** `string`

ISO 8601 start date (e.g. `2025-01-01T00:00:00.000Z`).

**toDate** `string`

ISO 8601 end date.

## Response

**totalTransfers** `integer`

Total number of transfers in the period.

**completedTransfers** `integer`

Number of successfully completed transfers.

**failedTransfers** `integer`

Number of failed transfers.

**totalVolumeRaw** `string`

Total transfer volume in base token units (returned as a string to preserve bigint precision).

**totalFlatFeeEarned** `integer`

Your share of SOL-denominated fees in the period, in lamports: your half of the percent fee on SOL transfers. The per-hop charge is not shared, so this is 0 for SPL transfers.

**tokenFeesEarned** `array`

Your share of the **percent** fee on SPL transfers, per mint: `{ tokenMint, tokenDecimals, amountRaw }`. Token units are never added to lamports.

**totalPayouts** `integer`

On-chain fee events in the period that credited your rewards wallet.

**isTestMode** `boolean`

Whether this summary reflects test-mode transfers.

```bash cURL theme={null}
curl "/api/v1/usage?fromDate=2025-01-01T00:00:00.000Z&toDate=2025-01-31T23:59:59.000Z" \
  -H "x-api-key: mh_live_abc123..."
```

```json 200 theme={null}
{
  "totalTransfers": 142,
  "completedTransfers": 130,
  "failedTransfers": 5,
  "totalVolumeRaw": "142000000000",
  "totalFlatFeeEarned": 5460000,
  "totalPayouts": 130,
  "tokenFeesEarned": [
    { "tokenMint": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "tokenDecimals": 6, "amountRaw": "2500000" }
  ],
  "isTestMode": false
}
```


# Register Webhook
Source: https://dev-docs.multihopper.com/api-reference/webhooks/create

POST /api/v1/webhooks
Register an endpoint to receive transfer lifecycle events

Registers a webhook endpoint. Returns a signing secret — store it securely, it is only shown once.

## Request body

**url** `string` *required*

The HTTPS URL to receive webhook events.

**events** `array`

List of event types to subscribe to. Defaults to all events if omitted.

Available events:

* `transfer.quote_created`
* `transfer.deposit_confirmed`
* `transfer.processing`
* `transfer.hop_complete`
* `transfer.completed`
* `transfer.failed`
* `transfer.expired`
* `transfer.refunded`
* `payout.completed`

## Response

**id** `integer`

Webhook endpoint ID.

**url** `string`

The registered URL.

**secret** `string`

HMAC-SHA256 signing secret prefixed with `whsec_`. **Shown once — store this securely.**

**events** `array`

Subscribed event types.

```bash cURL theme={null}
curl -X POST /api/v1/webhooks \
  -H "x-api-key: mh_live_abc123..." \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://your-app.com/webhooks/multihopper",
    "events": ["transfer.completed", "transfer.failed"]
  }'
```

```json 200 theme={null}
{
  "id": 1,
  "url": "https://your-app.com/webhooks/multihopper",
  "secret": "whsec_abc123...",
  "events": ["transfer.completed", "transfer.failed"]
}
```


# Delete Webhook
Source: https://dev-docs.multihopper.com/api-reference/webhooks/delete

DELETE /api/v1/webhooks/{endpointId}
Delete a registered webhook endpoint

## Path parameters

**endpointId** `integer` *required*

The webhook endpoint ID to delete.

## Response

**deleted** `boolean`

`true` if the endpoint was successfully deleted.

```bash cURL theme={null}
curl -X DELETE /api/v1/webhooks/1 \
  -H "x-api-key: mh_live_abc123..."
```

```json 200 theme={null}
{
  "deleted": true
}
```


# Webhook Events
Source: https://dev-docs.multihopper.com/api-reference/webhooks/events

Verify signatures and handle transfer lifecycle events

## Signature verification

Webhook payloads are signed with HMAC-SHA256 using your endpoint secret. Always verify the signature before processing a payload.

```javascript theme={null}
const crypto = require('crypto');

function verifyWebhook(payload, signature, secret) {
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expected)
  );
}

// In your handler:
const signature = req.headers['x-multihopper-signature'];
const isValid = verifyWebhook(req.body, signature, whsec_secret);
```

## Event types

| Event | Description |
| - | - |
| `transfer.quote_created` | A transfer has been created and quoted |
| `transfer.deposit_confirmed` | Funding transactions have been confirmed |
| `transfer.processing` | Transfer is actively being processed |
| `transfer.phase_changed` | Transfer moved to a new execution phase |
| `transfer.hop_complete` | An intermediate hop has completed |
| `transfer.completed` | Transfer has arrived at the recipient |
| `transfer.failed` | Transfer failed |
| `transfer.expired` | Transfer expired before funding was completed |
| `transfer.refunded` | Transfer was refunded |
| `transfer.recoverable` | Transfer failed with funds locked in on-chain accounts that can be rescued |
| `transfer.rescued` | Locked funds were successfully recovered to the sender |
| `transfer.rent_reclaimed` | Closed on-chain step accounts; rent returned to sender |
| `payout.completed` | An integrator reward claim has settled |

## Retry schedule

If your endpoint fails to return a `2xx` response, the event is retried on the following schedule:

| Attempt | Delay | Cumulative |
| - | - | - |
| 1 | Immediate | 0s |
| 2 | 30 seconds | 30s |
| 3 | 5 minutes | 5m 30s |
| 4 | 30 minutes | 35m 30s |
| 5 | 2 hours | 2h 35m |

After 5 failed attempts, the delivery is marked as permanently failed.


# List Webhooks
Source: https://dev-docs.multihopper.com/api-reference/webhooks/list

GET /api/v1/webhooks
List all registered webhook endpoints

## Response

**items** `array`

Array of webhook endpoint objects.

**Webhook fields**

**id** `integer`

Webhook endpoint ID.

**url** `string`

The registered URL.

**events** `array`

Subscribed event types.

**isActive** `boolean`

Whether the endpoint is active.

**createdAt** `string`

ISO 8601 creation timestamp.

```bash cURL theme={null}
curl /api/v1/webhooks \
  -H "x-api-key: mh_live_abc123..."
```

```json 200 theme={null}
{
  "items": [
    {
      "id": 1,
      "url": "https://your-app.com/webhooks/multihopper",
      "events": ["transfer.completed", "transfer.failed"],
      "isActive": true,
      "createdAt": "2025-01-10T00:00:00.000Z"
    }
  ]
}
```


# Compliance & screening
Source: https://dev-docs.multihopper.com/concepts/compliance

How TRM compliance screening works, what it costs, and what builders need to do

On networks where compliance is enabled (mainnet today), every route is screened against
sanctions and risk data before its funds move. Screening is **automatic and enforced on-chain** —
as a builder you do not run, attach, or sign anything to "pass" it. This page covers the two things
you *do* need to account for: the **screening fee** and the **verification window** (plus what
happens on a denial).

> [!NOTE]
>
> **You take no action to pass screening.** The MultiHopper keeper screens the route and submits
> the on-chain verification for you. The only builder-facing impacts are funding the screening fee
> and tolerating a short verification delay before hops execute.

## What gets screened

When the gate is on, the route's **origin** (the `sourceOwner` / funding wallet) and **every
recipient** in the route — including the final `recipientWallet` and all intermediate hops — are
screened together. The set is cryptographically bound to the route, so funds cannot be screened
against one set of addresses and then moved to another.

## The screening fee

| Property | Value |
| - | - |
| Amount | **0.002 SOL per screened wallet** on mainnet (a configured value, subject to change) |
| Wallets screened | Every hop (the recipient included), the sending wallet as both origin and route creator, and each destination; plus a second screen of any payout that runs more than about 6 hours after the route starts |
| Paid by | `sourceOwner` (the signing wallet) |
| Charged when | At deploy, in the orchestrator-init transaction of the `/prepare` bundle |
| Charged if flagged? | **Yes** — the fee is collected regardless of the screening outcome |
| Refunded? | **No** — it pays for the screen, so it is kept whether the route is clean or flagged |
| In `/estimate`? | **Yes** — `sol.breakdown.screeningFeeLamports`, counted in `requiredSolUpFrontLamports` |

> [!NOTE]
>
> The fee is the cost of screening the route's wallets and is not refunded. The per-wallet amount is
> configured per network and may change, so read it from `/estimate` rather than hard-coding it.

> [!WARNING]
>
> Ensure the `sourceOwner` wallet holds the transfer amount plus
> [`/estimate`](/api-reference/transfers/estimate)'s `requiredSolUpFrontLamports` before signing, or
> the deploy can fail for insufficient lamports. Pass the transfer's `arrivalSeconds` (and
> `destinationCount`) to the estimate so it prices the same wallets `/prepare` charges for.

## Lifecycle

```
create → prepare → sign + broadcast → confirm-broadcast
                                            │
                                            ▼
                              (route deployed, fee charged)
                                            │
                            keeper screens + verifies on-chain
                                            │
                        ┌───────────────────┴───────────────────┐
                        ▼                                        ▼
                   verified                                   flagged
                hops execute                          principal refunded,
              status → completed                       fee retained,
                                                      status → refunded
```

After your final [`confirm-broadcast`](/api-reference/transfers/confirm-broadcast), the transfer
sits in `processing` while the keeper screens the route and submits the on-chain verification. This
typically takes a few seconds. Once verified, hops begin executing and the transfer proceeds to
`completed` as normal. **Keep polling [`GET /transfers/{id}`](/api-reference/transfers/get) — no
action is required during this window.**

## When a wallet is flagged

If any screened address is flagged, the route is **not** executed:

* The **principal is refunded** to the `sourceOwner`.
* The **screening fee is retained**.
* The transfer ends in `refunded` status.
* For privacy and legal reasons, the specific reason for a flag is **not disclosed**.

## Enforced on-chain — not by the API

Compliance is a property of the deployed smart contract, not the API server or keeper. The required
compliance account is mandatory on every fund-moving instruction, and the program refuses to move
funds for a route that has not been verified while the gate is on. This means a route **cannot be
constructed to bypass screening**, whether it is built through this API or by hand. See the
[Security Model](/concepts/security) for the underlying guarantees.

## Networks

* **Mainnet** — the gate is **on**. Screening and the fee apply as described above.
* **Test mode** (`mh_test_*` keys) — use test-mode keys to integrate against the lifecycle without
  moving real value. Verify that your wallet budgets for the fee and that your code keeps polling
  through the verification window.


# Environments
Source: https://dev-docs.multihopper.com/concepts/environments

Devnet vs production — base URLs, dashboards, and API keys for each

MultiHopper runs two independent environments. They are fully separate deployments:
a key, integration, or route from one does **not** exist in the other. Pick the
environment first, then use its base URL **and** its dashboard throughout.

| | Devnet (testing) | Production (mainnet) |
| - | - | - |
| **Base URL** | `https://devnet.multihopper.com/api/v1` | `https://multihopper.com/api/v1` |
| **Dashboard** | [devnet.multihopper.com/developer/dashboard](https://devnet.multihopper.com/developer/dashboard) | [multihopper.com/developer/dashboard](https://multihopper.com/developer/dashboard) |
| **API keys** | `mh_test_…` only | `mh_live_…` and `mh_test_…` |
| **Solana cluster** | devnet | mainnet-beta |
| **EVM chains** ([guide](/guides/evm-chains)) | BNB Chain testnet, Arbitrum Sepolia, Robinhood Chain testnet | BNB Chain (native BNB) |
| **Funds** | devnet SOL / test tokens | real assets |

> [!WARNING]
>
> Each environment **only issues its own keys**, and a key is bound to the cluster of the
> deployment that minted it — it is not switched by the key prefix. To build against
> Solana devnet you must create your key from the **devnet** dashboard above; a key minted
> on the production dashboard will not work against devnet.

## Which one should I use?

Start on **devnet** while you build and test — it uses devnet SOL, so mistakes cost
nothing. Move to **production** once your integration works end to end.

The [Quickstart](/quickstart) and the interactive [API Reference](/api-reference/introduction)
both default to production; use the **server dropdown** at the top of any API Reference page
to switch the examples to devnet.

## Compliance differs by environment

TRM compliance screening is enabled per environment. It is currently **on for mainnet** and
may be toggled on devnet for testing. See [Compliance & screening](/concepts/compliance)
for what that means for fees and denied routes.


# Keepers
Source: https://dev-docs.multihopper.com/concepts/keepers

Permissionless executors that trigger hop and orchestrator step execution on-chain

## What is a Keeper?

A **keeper** is any off-chain process that monitors pending MultiHopper hops and orchestrator steps, then submits the corresponding on-chain transaction when the scheduled time arrives.

Keepers are the "automation layer" of the protocol — they bridge the gap between on-chain timelock enforcement and real-world execution timing.

## What Keepers Execute

Keepers interact with two programs:

### MultiHopper Core — Hop Execution

```
1. Keeper monitors route state (via API or on-chain)
2. A hop's execute_at time is reached
3. Keeper submits trigger_hop transaction to the Core program
4. Program validates: timing, sequencing, prepaid_hops limit
5. On success: wrapper tokens transfer to next recipient, hop marked complete
6. On failure: transaction reverts, no state change
```

### Orchestrator — Step Execution

```
1. Keeper monitors OrchestratorStep accounts
2. A step's execute_at time is reached
3. Keeper submits the appropriate step instruction:
   - execute_step_transfer     → move lamports between accounts
   - execute_step_wrap_sol     → wrap SOL into the route vault
   - execute_step_token_transfer / execute_step_wrap_token → SPL token operations
4. On success: step marked complete, keeper earns keeper_share_bps of deposited funds
5. remaining_steps on OrchestratorConfig decrements
```

The keeper has no authority over funds. Both programs enforce all constraints — keepers only provide the trigger.

## Permissionless Execution

Execution is **permissionless**: any wallet can submit a valid step or hop execution. The programs validate correctness independently of who submits.

> [!TIP]
>
> If a designated keeper goes offline, any other executor can pick up pending steps and hops. Routes and orchestrators do not expire due to keeper failures.

## Keeper Incentives

The `OrchestratorConfig` account includes a `keeper_share_bps` field (basis points). When a keeper successfully executes an orchestrator step, they earn a proportional share of the lamports deposited for that step.

This creates an open, competitive market for route deployment execution — anyone can run a keeper and earn fees for timely execution.

## Current Keeper Infrastructure

MultiHopper operates a **scheduler service** (a Node.js cron process) that automatically monitors all active routes and orchestrators and submits executions at the scheduled time.

This scheduler is:

* Non-custodial — it can trigger steps and hops but cannot redirect funds
* Redundant — execution remains possible without it since any keeper can act
* Observable — execution history is indexed and queryable via the API

## Failure Recovery

If an orchestrator step fails on-chain:

* **`refund_failed_step`** — returns deposited funds to the route creator
* **`rescue_step`** — admin escape hatch for permanently stuck steps (requires privileged authority)
* **`close_step`** — closes a completed or refunded step account to reclaim rent

After all steps are resolved, `close_orchestrator` reclaims the `OrchestratorConfig` account rent.

> [card] [Orchestrator](/concepts/orchestrator)
>
> Learn how the Orchestrator program coordinates multi-step route deployment.


# Orchestrator
Source: https://dev-docs.multihopper.com/concepts/orchestrator

Permissionless step-based execution engine for route deployment

## What is the Orchestrator?

The **Orchestrator** is a separate Solana program (`4TPCmR2uN3hDM1FbTsf7ZtFXwXGSz4u1Kxv5YHj6eruX`) that coordinates the multi-transaction sequence required to deploy a MultiHopper route.

Deploying a route involves multiple on-chain operations: funding intermediate accounts, wrapping tokens into vaults, and initializing route state. The Orchestrator breaks this sequence into discrete **steps** that any keeper can execute permissionlessly — removing the requirement for the route creator to sign and submit every setup transaction themselves.

## OrchestratorConfig

When a route deployment begins, an `OrchestratorConfig` account is created on-chain:

| Field | Type | Description |
| - | - | - |
| `orchestrator_id` | `[u8; 32]` | Unique 32-byte orchestrator identifier |
| `creator` | `Pubkey` | Wallet that initiated the orchestrator |
| `keeper_share_bps` | `u16` | Keeper incentive in basis points — share of step deposits earned per executed step |
| `steps_count` | `u8` | Total number of steps in this orchestrator |
| `remaining_steps` | `u16` | Steps not yet completed — decrements on each successful execution |
| `bump` | `u8` | PDA bump seed |

The account address is derived as: `PDA: [b"orchestrator", orchestrator_id]`

## Step Types

Each `OrchestratorStep` account has an `execute_at` timestamp and one of three types:

| Step Type | Instruction | Description |
| - | - | - |
| `transfer` | `execute_step_transfer` | Transfers SOL lamports between accounts (e.g. fund an intermediate wallet) |
| `wrap_sol` | `execute_step_wrap_sol` | Wraps SOL into the route vault via the MultiHopper Core program |
| `wrap_token` | `execute_step_wrap_token` | Wraps an SPL token into the route vault |

Step accounts are addressed as: `PDA: [b"orchestrator_step", orchestrator_id, step_index]`

There is also a token-specific step initialization path (`initialize_step_token`) for SPL token steps, which records the destination wallet, mint, and amount.

## Step Lifecycle

```
INITIALIZE_ORCHESTRATOR   Create OrchestratorConfig with step sequence
         |
         ▼
INITIALIZE_STEP(S)        Create each OrchestratorStep account with type + execute_at
         |
         ▼
EXECUTE_STEP(S)           Keepers execute each step permissionlessly at the scheduled time
         |
         ▼
CLOSE_STEP(S)             Completed/refunded steps closed to reclaim rent
         |
         ▼
CLOSE_ORCHESTRATOR        Final cleanup — closes OrchestratorConfig, reclaims remaining rent
```

## Failure Recovery

If a step cannot be executed on-chain:

* **`refund_failed_step`** — returns the deposited lamports to the creator. The step must be in a failed state for this to succeed.
* **`rescue_step`** — privileged instruction that bypasses normal constraints to recover funds from a permanently stuck step.

After all steps are either completed or refunded, `close_orchestrator` closes the config account.

## Keeper Incentives

The `keeper_share_bps` field determines how much of each step's deposited funds the executing keeper earns. This is expressed in basis points (1 bps = 0.01%).

For example, with `keeper_share_bps = 50` (0.5%), a step that has 1,000,000 lamports deposited would yield 5,000 lamports to the keeper on successful execution.

This creates open competition for step execution — any operator can run a keeper and earn fees for timely, correct execution.

> [card] [Keepers](/concepts/keepers)
>
> Learn how keepers monitor and execute pending steps and hops.


# Pricing & revenue share
Source: https://dev-docs.multihopper.com/concepts/pricing

How transfer fees are calculated, how the tier is chosen, and how integrators are paid

Every fee is set by the program's **on-chain fee schedule** and charged inside the route-creation transaction. The API quotes exactly what that transaction will charge, and your half of the percent fee is paid to you in the same transaction.

> [!TIP]
>
> Always price with [`POST /transfers/estimate`](/api-reference/transfers/estimate). It reads the live
> schedule of the cluster you are calling, so it stays correct when the schedule changes. The table
> below is for orientation only.

## What a transfer costs

Two commercial components, both computed on the transfer's **hop amount**: what the recipient (or all destinations together) receives.

| Component | Formula | Paid in |
| - | - | - |
| Percent fee | `floor(hopAmount × percentFeeBps / 10000)` | the transferred token (lamports for SOL) |
| Per-hop charge | `flatFeeLamportsPerRoute + flatFeeLamportsPerHop × hops` | SOL (lamports) |

The estimate returns both, plus the SOL you need up front for account rent, transaction fees and keeper funding (`sol.requiredSolUpFrontLamports`). Those are network costs, not MultiHopper revenue.

For **SOL** transfers, `amountRaw` is the total your wallet spends, fees included: `hopAmountRaw + percentFeeRaw + totalFlatFeeLamports ≤ amountRaw`. For **SPL** transfers, the token side is `hopAmountRaw + percentFeeRaw ≤ amountRaw`, and the per-hop charge is a separate SOL outflow.

## How the tier is chosen

The per-hop charge ramps with the transfer's USD value. The program works out that value itself, and the API reproduces it exactly:

1. It reads the spot price from the Raydium CLMM pool it is given at route creation.
2. It values the **hop amount** (after fees), not the gross amount.
3. It picks the first tier where that value is `≤` the tier's upper bound.

The estimate reports the value that decided the tier as `usdValueMicros` (USD × 10⁶) and its index as `tierIndex`. `priceSource: "onchain_pool"` means the quote came from the same pool the program will read. Any other value means the pool couldn't be read and the quote is an estimate.

> [!NOTE]
>
> **Just above a tier boundary** there can be no exact answer: one tier's fee leaves a hop amount in
> the tier below, and that tier's fee leaves one in the tier above. The API then sets the hop amount
> to the top of the lower tier and returns `cappedAtTierBoundary: true`. Your wallet spends slightly
> **less** than `amountRaw`, never more.

If the pool price crosses a boundary between your quote and [`/prepare`](/api-reference/transfers/prepare), `/prepare` returns `MH_040`. Create a new transfer to re-quote.

## The fee schedule

This schedule is **live on mainnet** (since 2026-09-28) and on devnet. The percent fee is 0.50% at every size. The per-hop charge is free up to $50, ramps linearly to 0.002 SOL per hop at $500, and stays flat above that:

| Tier | Hop amount value (USD) | Per-hop charge |
| - | - | - |
| 0 | ≤ \$50.00 | 0 |
| 1 | ≤ \$106.25 | 125,000 lamports |
| 2 | ≤ \$162.50 | 375,000 lamports |
| 3 | ≤ \$218.75 | 625,000 lamports |
| 4 | ≤ \$275.00 | 875,000 lamports |
| 5 | ≤ \$331.25 | 1,125,000 lamports |
| 6 | ≤ \$387.50 | 1,375,000 lamports |
| 7 | ≤ \$443.75 | 1,625,000 lamports |
| 8 | ≤ \$500.00 | 1,875,000 lamports |
| 9 | above \$500 | 2,000,000 lamports |

The per-hop charge is set in lamports, so it doesn't move with the SOL price. The USD value only decides which tier applies.

### Worked example

1 SOL at \$120, 3 hops:

| | lamports |
| - | - |
| `amountRaw` (wallet spends) | 1,000,000,000 |
| tier | 2 (hop amount worth \$119.27) |
| per-hop charge, 3 × 375,000 | 1,125,000 |
| percent fee, 0.50% | 4,969,527 |
| **hop amount (recipient receives)** | **993,905,472** |
| your share (half of the percent fee) | 2,484,763 |

## Revenue share

Integrators receive **50% of the percent fee** on every transfer created with their API key. The per-hop charge is not shared: it goes entirely to MultiHopper. The split happens atomically inside the route-creation transaction and goes straight to your registered rewards wallet. There's no balance to accrue and nothing to claim.

Before your first transfer, your rewards wallet must already hold the rent-exempt minimum for an empty account (`getMinimumBalanceForRentExemption(0)`), or `/prepare` returns `MH_091`. Small fee shares can't create a new account on their own.

[`GET /usage`](/api-reference/usage) reports what you have earned: SOL-denominated shares in `totalFlatFeeEarned`, SPL percent-fee shares per mint in `tokenFeesEarned`, and `totalPayouts` settled on chain.


# Routes
Source: https://dev-docs.multihopper.com/concepts/routes

The core primitive — a programmable, sequenced token transfer pipeline

## What is a Route?

A **route** is the fundamental unit of MultiHopper. It defines a complete token transfer pipeline: a sequence of recipients and execution times that play out automatically on-chain after the route is funded.

Think of a route as a smart payment program you deploy once and let run.

## RouteConfig Fields

The `RouteConfig` on-chain account stores the full route definition:

| Field | Type | Description |
| - | - | - |
| `route_id` | `[u8; 32]` | Unique 32-byte route identifier |
| `creator` | `Pubkey` | Wallet that created the route |
| `original_mint` | `Pubkey` | Mint address of the deposited token (or native SOL mint) |
| `route_token_mint` | `Pubkey` | Token2022 wrapper mint address |
| `mint_authority` | `Pubkey` | PDA with authority to mint/burn wrapper tokens |
| `source_owner` | `Option<Pubkey>` | Optional source wallet — used by the abstraction path to link the route to an origin wallet |
| `hops` | `Vec<Hop>` | Ordered list of transfer steps (up to 64 hops) |
| `hop_amount` | `u64` | Single token amount shared across all hops (in base units) |
| `is_finalized` | `bool` | Whether the route has been fully initialized and locked |
| `created_at` | `i64` | Unix timestamp of route creation |
| `prepaid_hops` | `u8` | Number of hops that protocol fees have been paid for — execution is rejected beyond this limit |
| `provider_id` | `Option<[u8; 16]>` | Optional integrator identifier from a registered Provider account |
| `reference_id` | `Option<[u8; 16]>` | Optional external reference ID set by the integrator |

### Hops

Each hop within a route specifies:

| Field | Description |
| - | - |
| `recipient` | Solana wallet address receiving tokens at this step |
| `execute_at` | Unix timestamp — the earliest this hop can execute |

## Route Variants

Two route creation instructions exist depending on the asset type:

| Instruction | Use Case |
| - | - |
| `initialize_route` | SPL token routes |
| `initialize_route_sol` | Native SOL routes (uses a dedicated `sol_vault` PDA) |
| `initialize_route_provider` | SPL route with a registered provider and optional reference ID |
| `initialize_route_provider_sol` | SOL route with a registered provider and optional reference ID |

## Route Constraints

* Routes are **immutable** after finalization. The hop sequence, recipients, and timing cannot be changed.
* Hops execute in **strict order**. Hop `N` cannot run until hop `N-1` is complete.
* Timing is enforced by the **Solana clock** on-chain. No hop can run before its `execute_at` time.
* Execution is gated by **`prepaid_hops`** — only hops within the prepaid count can execute.

## Route Limits

| Constraint | Value |
| - | - |
| Maximum hops per route | 64 |
| Supported tokens | SOL, SPL, Token2022 |

## Closing a Route

Once a route is fully settled (all hops complete, vault emptied), the `close_route` instruction reclaims the `RouteConfig` account rent and returns lamports to the creator.

## Identifying Routes

Each route is identified by its `route_id` — a 32-byte UUID stored as a 64-character hex string (e.g. `a1b2c3d4e5f6...`). The on-chain account address is derived as:

```
PDA: [b"route", route_id_le_bytes]
```

where `route_id_le_bytes` is the little-endian byte representation of the route ID. Use this ID to query route status via the API or track on-chain state.

> [card] [Route Lifecycle](/protocol/route-lifecycle)
>
> See how routes move from creation through settlement.


# Security Model
Source: https://dev-docs.multihopper.com/concepts/security

Trust assumptions, threat model, and on-chain enforcement guarantees

## Design Philosophy

MultiHopper is designed to minimize trust. Every constraint that matters for fund safety is enforced by the smart contract — not by an API server, a keeper, or a UI.

The guiding principle: **off-chain components provide convenience; on-chain programs provide guarantees.**

## What the Protocol Guarantees

| Guarantee | Mechanism |
| - | - |
| Tokens cannot be redirected to unintended recipients | Route recipients are immutable after creation; enforced on-chain |
| Hops cannot execute before their scheduled time | On-chain clock validation in `execute_hop` instruction |
| Hops cannot skip or execute out of order | Sequential state machine enforced in program logic |
| Original tokens cannot be withdrawn mid-route | Vault can only be emptied via `unwrap` after all hops complete |
| 1:1 wrapper/original backing at all times | Mint/burn logic enforced by the program |
| Only authorized executors can trigger hops | Access control checks in instruction handlers |

## Trust Assumptions

### What you must trust

* **The MultiHopper Core program** — all protocol logic lives here. The program is the root of trust.
* **The Solana runtime** — transaction execution and clock accuracy.
* **The Token2022 runtime** — permanent delegate and transfer hook invocation.

### What you do not need to trust

* **The API server** — it builds transactions but cannot execute them without your signature.
* **The keeper/scheduler** — it can trigger hops but cannot redirect funds. If it misbehaves, it simply fails to execute on time; it cannot steal or misroute.
* **The indexer** — read-only; it has no authority over any on-chain state.
* **The MultiHopper team** — funds are secured by program logic, not by operator keys.

## Threat Model

> [accordion] Route tracing / analysis
>
> MultiHopper's multi-hop routing increases the abstraction between sender and final recipient, which can make naive on-chain analysis more complex. However, all transfers are publicly visible on Solana and auditable.

> [accordion] Execution censorship
>
> If the MultiHopper scheduler is censored or goes offline, anyone can execute pending hops directly. The protocol cannot be censored at the smart contract level.

> [accordion] Keeper failures
>
> A keeper failure delays execution but does not result in fund loss. Hops stay pending indefinitely and can be triggered by any executor.

> [accordion] Smart contract risk
>
> As with any on-chain protocol, bugs in the program logic are a risk. The program should be audited before significant value is routed through it. Audit reports will be linked here as they are completed.

> [accordion] Permanent delegate misuse
>
> The permanent delegate is scoped to wrapper mints created by the MultiHopper program. It cannot be used to access original tokens in the vault or any other user tokens.

## Audit Status

> [!WARNING]
>
> MultiHopper is in active development. Smart contract audits are planned prior to mainnet launch with significant TVL. Do not route funds exceeding your risk tolerance until audits are published.

Audit reports will be published here when available.

## Responsible Disclosure

If you discover a security vulnerability in the MultiHopper protocol or infrastructure, please report it to **[security@multihopper.com](mailto:security@multihopper.com)**.

Do not disclose vulnerabilities publicly before coordinating with the team.


# Wrapper Tokens
Source: https://dev-docs.multihopper.com/concepts/wrapper-tokens

How MultiHopper routes assets without ever moving original tokens mid-flight

## The Problem with Moving Originals

Routing tokens through multiple recipients directly requires either:

* Trusting each intermediate recipient to forward funds (custodial risk), or
* Requiring every intermediate party to sign each step (coordination overhead)

MultiHopper solves this with a **vault-backed wrapper token** architecture.

## How Wrapper Tokens Work

When a route is funded:

1. **Original tokens are deposited** into a program-controlled vault. They stay there until final redemption.
2. **Wrapper tokens are minted** 1:1 against the vault balance using a Token2022 mint.
3. **The protocol uses the permanent delegate** to move wrapper tokens through the hop sequence without requiring intermediate recipient signatures.
4. **The final recipient redeems** wrapper tokens by burning them, releasing the original tokens from the vault.

Original tokens never move mid-route. Only wrapper tokens flow.

## Token2022 Permanent Delegate

The permanent delegate is a Token2022 extension that grants a designated program the ability to transfer tokens from *any* holder of that mint — without the holder needing to sign.

In MultiHopper, the **MultiHopper Core program** is the permanent delegate for all wrapper mints it creates. This is what enables trustless, programmatic hop execution.

> [!WARNING]
>
> The permanent delegate is scoped to wrapper tokens only. It has no authority over original tokens in the vault or any other token in a user's wallet.

## Metadata Pointer

Each wrapper mint uses the Token2022 **metadata pointer** extension to store route metadata directly on-chain:

* Hop sequence
* Original token mint
* Vault address
* Route creation timestamp

This makes wrapper tokens self-describing — anyone can inspect a wrapper mint and understand the full route it represents.

## Transfer Hook

A Token2022 **transfer hook** is attached to every wrapper mint. The hook is implemented by the **Transfer Hook Guard** program and runs on every wrapper token transfer, enforcing:

* Only the protocol program can move wrapper tokens (not arbitrary transfers)
* Transfer is within an active, valid route context

## 1:1 Backing Guarantee

At every point in the route lifecycle:

```
wrapper tokens in circulation == original tokens in vault
```

This invariant is maintained by the program logic:

* Minting only occurs when an equal amount is deposited
* Burning only occurs when releasing an equal amount from the vault
* No partial mints or burns are possible

## Why Not Just Use the Original Token?

Using wrapper tokens instead of the original token:

* Keeps original assets in a single, auditable vault
* Avoids requiring recipient signatures at each hop
* Allows the protocol to enforce routing rules at the token level (via transfer hook)
* Normalizes SOL, SPL, and Token2022 tokens into a single interface

> [card] [How It Works](/protocol/how-it-works)
>
> See the full wrapper token flow from deposit through redemption.


# Agentic Integration
Source: https://dev-docs.multihopper.com/guides/agentic-integration

Run autonomous multi-hop transfers from an agent or automated backend

## Overview

When integrating Multihopper into an automated or agentic workflow, the transfer lifecycle splits into two distinct halves:

* **API-managed** — create, prepare, confirm-broadcast, and monitor via REST
* **Client-managed** — sign and broadcast transactions to Solana (requires wallet access)

The sign and broadcast steps are intentionally handled client-side: your private key never leaves your environment.

## Transfer lifecycle for agents

```
1. POST /transfers                        → create transfer, receive transferId
2. POST /transfers/:id/prepare            → receive preparedTxs (unsigned base64 txs)
3. [CLIENT] Sign and broadcast keeperFundingTx FIRST
4. POST /transfers/:id/confirm-broadcast  → record keeperFundingSignature immediately
5. [CLIENT] Sign and broadcast routeInitTxs → orchestratorInitTx → sessionInitTxs in order
6. POST /transfers/:id/confirm-broadcast  → record remaining signatures, activate transfer
7. GET  /transfers/:id                    → poll until completed | failed
```

Steps 3 and 5 happen entirely outside the API. No private key material is sent to the server.

`confirm-broadcast` is called **twice**: once immediately after `keeperFundingTx` (step 4), and once after the rest (step 6). This prevents double-funding if deployment is interrupted and `/prepare` is called again.

***

## Transaction signing

`preparedTxs` contains four groups of transactions that must be signed in order. Each group uses either a VersionedTransaction (v0) or a legacy Transaction — the signing approach differs.

| Field | Tx type | Broadcast order | Notes |
| - | - | - | - |
| `keeperFundingTx` | VersionedTransaction (v0) | **1st** | Broadcast and confirm first; record signature immediately via `confirm-broadcast` |
| `routeInitTxs[]` | VersionedTransaction (v0) | 2nd | Server pre-signs ephemeral keys; preserve existing sigs |
| `orchestratorInitTx` | Legacy Transaction | 3rd | Plain partial sign |
| `sessionInitTxs[]` | VersionedTransaction (v0) | 4th | Server pre-signs; preserve existing sigs |

> [!WARNING]
>
> The server partially pre-signs VersionedTransactions with ephemeral keypairs. Your signing step must **add your signature** to the existing slot without overwriting the server's partial signatures.

Any field that is `null` in `preparedTxs` is already confirmed on-chain from a previous broadcast attempt — skip it.

### Python

**Dependencies:** `pip install solders base58`

```python theme={null}
import base64
from solders.keypair import Keypair
from solders.transaction import VersionedTransaction, Transaction
import base58

def load_keypair(private_key_base58: str) -> Keypair:
    secret = base58.b58decode(private_key_base58)
    return Keypair.from_bytes(secret)

def sign_versioned(base64_tx: str, keypair: Keypair) -> str:
    """Sign a VersionedTransaction (v0), preserving existing partial signatures."""
    tx = VersionedTransaction.from_bytes(base64.b64decode(base64_tx))
    # v0 signing payload: version prefix byte (0x80) + serialised message bytes
    msg_bytes = bytes([0x80]) + bytes(tx.message)
    our_sig = keypair.sign_message(msg_bytes)
    # Find our pubkey's slot in the signature array and replace only that entry
    account_keys = list(tx.message.account_keys)
    idx = next(i for i, k in enumerate(account_keys) if k == keypair.pubkey())
    sigs = list(tx.signatures)
    sigs[idx] = our_sig
    return base64.b64encode(bytes(VersionedTransaction.populate(tx.message, sigs))).decode()

def sign_legacy(base64_tx: str, keypair: Keypair) -> str:
    """Sign a legacy Transaction."""
    tx = Transaction.from_bytes(base64.b64decode(base64_tx))
    tx.partial_sign([keypair], tx.message.recent_blockhash)
    return base64.b64encode(bytes(tx)).decode()

def sign_prepared_txs(prepared_txs: dict, keypair: Keypair) -> dict:
    signed = {}
    if prepared_txs.get("routeInitTxs"):
        signed["routeInitTxs"] = [
            {"base64": sign_versioned(e["base64"], keypair)}
            for e in prepared_txs["routeInitTxs"]
        ]
    if prepared_txs.get("orchestratorInitTx"):
        signed["orchestratorInitTx"] = sign_legacy(
            prepared_txs["orchestratorInitTx"], keypair
        )
    if prepared_txs.get("sessionInitTxs"):
        signed["sessionInitTxs"] = [
            sign_versioned(b, keypair) for b in prepared_txs["sessionInitTxs"]
        ]
    if prepared_txs.get("keeperFundingTx"):
        signed["keeperFundingTx"] = sign_versioned(
            prepared_txs["keeperFundingTx"], keypair
        )
    return signed
```

### TypeScript

**Dependencies:** `npm install @solana/web3.js bs58`

```typescript theme={null}
import { Keypair, VersionedTransaction, Transaction } from "@solana/web3.js";

function signVersioned(base64Tx: string, keypair: Keypair): string {
  const tx = VersionedTransaction.deserialize(Buffer.from(base64Tx, "base64"));
  tx.sign([keypair]);
  return Buffer.from(tx.serialize()).toString("base64");
}

function signLegacy(base64Tx: string, keypair: Keypair): string {
  const tx = Transaction.from(Buffer.from(base64Tx, "base64"));
  tx.partialSign(keypair);
  return Buffer.from(tx.serialize({ requireAllSignatures: false })).toString("base64");
}

interface PreparedTxs {
  routeInitTxs?: { base64: string }[] | null;
  orchestratorInitTx?: string | null;
  sessionInitTxs?: string[] | null;
  keeperFundingTx?: string | null;
}

function signPreparedTxs(preparedTxs: PreparedTxs, keypair: Keypair): PreparedTxs {
  const signed: PreparedTxs = {};
  if (preparedTxs.routeInitTxs?.length) {
    signed.routeInitTxs = preparedTxs.routeInitTxs.map(e => ({
      base64: signVersioned(e.base64, keypair),
    }));
  }
  if (preparedTxs.orchestratorInitTx) {
    signed.orchestratorInitTx = signLegacy(preparedTxs.orchestratorInitTx, keypair);
  }
  if (preparedTxs.sessionInitTxs?.length) {
    signed.sessionInitTxs = preparedTxs.sessionInitTxs.map(b =>
      signVersioned(b, keypair)
    );
  }
  if (preparedTxs.keeperFundingTx) {
    signed.keeperFundingTx = signVersioned(preparedTxs.keeperFundingTx, keypair);
  }
  return signed;
}
```

***

## Broadcasting to Solana

Signed transactions must be broadcast in a strict order. Each group must reach `confirmed` status before the next group is sent — later transactions depend on accounts created by earlier ones.

### Broadcast order

```
keeperFundingTx  →  routeInitTxs[0..N]  →  orchestratorInitTx  →  sessionInitTxs[0..N]  →  dispersionInitTxs[0..N]
```

`dispersionInitTxs` is only non-empty for a [multi-destination](/guides/multi-destination) transfer.
It's signed by `sourceOwner` alone, like `sessionInitTxs`.

> [!WARNING]
>
> **`keeperFundingTx` must be broadcast and confirmed first.** Call `confirm-broadcast` with just the `keeperFundingSignature` immediately after — before broadcasting anything else. This is required to prevent double-funding if deployment is interrupted.

> [!WARNING]
>
> Wait for each `routeInitTx` to reach `confirmed` before broadcasting the next one. Allow an additional 3 seconds after the last `routeInitTx` and after `orchestratorInitTx` for account state to propagate across RPC nodes, especially on devnet.

### Python

```python theme={null}
import time
import requests

def broadcast_and_confirm(base64_tx: str, label: str, rpc_url: str) -> str:
    """Send a signed transaction to the RPC and wait for confirmation."""
    resp = requests.post(rpc_url, json={
        "jsonrpc": "2.0", "id": 1,
        "method": "sendTransaction",
        "params": [base64_tx, {"encoding": "base64", "skipPreflight": False}],
    }, timeout=30)
    resp.raise_for_status()
    result = resp.json()
    if "error" in result:
        raise RuntimeError(f"{label} failed: {result['error']}")
    sig = result["result"]
    print(f"  {label}: {sig}")
    for _ in range(12):
        time.sleep(5)
        status = requests.post(rpc_url, json={
            "jsonrpc": "2.0", "id": 1,
            "method": "getSignatureStatuses",
            "params": [[sig], {"searchTransactionHistory": True}],
        }, timeout=30).json()
        val = (status.get("result", {}).get("value") or [None])[0]
        if val and val.get("confirmationStatus") in ("confirmed", "finalized"):
            return sig
    return sig  # proceed after 60s timeout

def broadcast_signed_txs(
    signed: dict, rpc_url: str, transfer_id: int, api_base: str, api_headers: dict
) -> dict:
    """Broadcast all signed transactions in the correct order.
    Calls confirm-broadcast immediately after keeperFundingTx to prevent double-funding.
    Returns the final confirm-broadcast body."""
    import uuid
    signatures: dict = {}

    # 1. keeperFundingTx FIRST — record immediately
    if signed.get("keeperFundingTx"):
        sig = broadcast_and_confirm(signed["keeperFundingTx"], "keeperFundingTx", rpc_url)
        signatures["keeperFundingSignature"] = sig
        requests.post(
            f"{api_base}/api/v1/transfers/{transfer_id}/confirm-broadcast",
            json={"routeInitSignatures": [], "keeperFundingSignature": sig},
            headers={**api_headers, "Idempotency-Key": str(uuid.uuid4())},
            timeout=30,
        ).raise_for_status()

    # 2. routeInitTxs
    route_sigs = []
    for i, entry in enumerate(signed.get("routeInitTxs") or []):
        sig = broadcast_and_confirm(entry["base64"], f"routeInitTxs[{i}]", rpc_url)
        route_sigs.append(sig)
        if i < len(signed["routeInitTxs"]) - 1:
            time.sleep(3)
    if route_sigs:
        signatures["routeInitSignatures"] = route_sigs
        time.sleep(3)

    # 3. orchestratorInitTx
    if signed.get("orchestratorInitTx"):
        sig = broadcast_and_confirm(signed["orchestratorInitTx"], "orchestratorInitTx", rpc_url)
        signatures["orchestratorInitSignature"] = sig
        time.sleep(3)

    # 4. sessionInitTxs
    session_sigs = []
    for i, b64 in enumerate(signed.get("sessionInitTxs") or []):
        sig = broadcast_and_confirm(b64, f"sessionInitTxs[{i}]", rpc_url)
        session_sigs.append(sig)
    if session_sigs:
        signatures["sessionInitSignatures"] = session_sigs

    return signatures
```

### TypeScript

```typescript theme={null}
import { Connection } from "@solana/web3.js";

const connection = new Connection(process.env.SOLANA_RPC_URL!, "confirmed");

async function broadcastAndConfirm(base64Tx: string, label: string): Promise<string> {
  const sig = await connection.sendRawTransaction(
    Buffer.from(base64Tx, "base64"),
    { skipPreflight: false }
  );
  console.log(`  ${label}: ${sig}`);
  await connection.confirmTransaction(sig, "confirmed");
  return sig;
}

async function broadcastSignedTxs(
  signed: PreparedTxs,
  confirmBroadcast: (body: Record<string, unknown>) => Promise<void>
): Promise<Record<string, unknown>> {
  const signatures: Record<string, unknown> = {};

  // 1. keeperFundingTx FIRST — record immediately to prevent double-funding on resume
  if (signed.keeperFundingTx) {
    const sig = await broadcastAndConfirm(signed.keeperFundingTx, "keeperFundingTx");
    signatures.keeperFundingSignature = sig;
    await confirmBroadcast({ routeInitSignatures: [], keeperFundingSignature: sig });
  }

  // 2. routeInitTxs
  const routeSigs: string[] = [];
  for (let i = 0; i < (signed.routeInitTxs?.length ?? 0); i++) {
    const sig = await broadcastAndConfirm(signed.routeInitTxs![i].base64, `routeInitTxs[${i}]`);
    routeSigs.push(sig);
    if (i < signed.routeInitTxs!.length - 1) {
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  if (routeSigs.length) {
    signatures.routeInitSignatures = routeSigs;
    await new Promise(r => setTimeout(r, 3000));
  }

  // 3. orchestratorInitTx
  if (signed.orchestratorInitTx) {
    const sig = await broadcastAndConfirm(signed.orchestratorInitTx, "orchestratorInitTx");
    signatures.orchestratorInitSignature = sig;
    await new Promise(r => setTimeout(r, 3000));
  }

  // 4. sessionInitTxs
  const sessionSigs: string[] = [];
  for (const [i, b64] of (signed.sessionInitTxs ?? []).entries()) {
    sessionSigs.push(await broadcastAndConfirm(b64, `sessionInitTxs[${i}]`));
  }
  if (sessionSigs.length) signatures.sessionInitSignatures = sessionSigs;

  return signatures;
}
```

***

## Handling expiry and resume

Solana blockhashes expire roughly 60 seconds after the `/prepare` call. If broadcast fails mid-way — due to expiry, an RPC error, or a process crash — call `/prepare` again with a **new `Idempotency-Key`**.

The server inspects the chain and returns `null` for any group already confirmed. The signing and broadcast helpers above skip `null` fields automatically.

```json theme={null}
{
  "preparedTxs": {
    "routeInitTxs": null,            // already on-chain — skip
    "orchestratorInitTx": null,      // already on-chain — skip
    "sessionInitTxs": ["AQAAAA..."], // still needed
    "keeperFundingTx": "AQAAAA..."   // still needed
  }
}
```

Repeat: sign the non-null fields → broadcast → confirm-broadcast. The server merges with the existing on-chain state.

***

## Compliance & screening

On compliance-enabled networks (mainnet today) every route is screened against sanctions/risk data
**automatically, after deployment, by the keeper** — your agent does nothing to "pass" screening.
Two things to account for:

* **Budget the screening fee.** The `/prepare` bundle takes 0.002 SOL (on mainnet, a configured
  value) from `sourceOwner` for each wallet the route screens. `/estimate` quotes it as
  `sol.breakdown.screeningFeeLamports` and counts it in `requiredSolUpFrontLamports`; pass the
  transfer's `arrivalSeconds` so late payouts are priced. It is the cost of the screen, so it is
  **not refunded**, whether the route is clean or flagged. The wallet must hold
  `requiredSolUpFrontLamports` plus the transfer amount at deploy time, or the deploy can fail for
  insufficient lamports.
* **Expect a short verification window.** After your final `confirm-broadcast`, the transfer sits in
  `processing` while the keeper verifies compliance, then hops begin executing. Keep polling — no
  action is needed. If a wallet is flagged, the transfer ends as `refunded`: the principal is
  returned and the screening fee is retained.

See [Compliance & screening](/concepts/compliance) for the full lifecycle.

***

## Full autonomous loop (TypeScript)

```typescript theme={null}
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";

const API_BASE = "https://multihopper.com";
const API_KEY  = process.env.MH_API_KEY!;
const keypair  = Keypair.fromSecretKey(bs58.decode(process.env.SOLANA_PRIVATE_KEY!));
const headers  = { "x-api-key": API_KEY, "Content-Type": "application/json" };

async function mhTransfer(params: {
  sourceOwner: string;
  recipientWallet: string;
  amountRaw: string;
  amountTokens: string;
  tokenMint: string;
  tokenDecimals: number;
  tokenSymbol?: string;
  hops?: number;
  arrivalSeconds?: number;
}) {
  // 1. Create
  const transfer = await fetch(`${API_BASE}/api/v1/transfers`, {
    method: "POST",
    headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify(params),
  }).then(r => r.json());

  const id = transfer.id;

  // Helper: call confirm-broadcast
  const confirmBroadcast = async (body: Record<string, unknown>) => {
    await fetch(`${API_BASE}/api/v1/transfers/${id}/confirm-broadcast`, {
      method: "POST",
      headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify(body),
    });
  };

  // 2. Prepare → sign → broadcast (with retry on expiry)
  // broadcastSignedTxs calls confirmBroadcast once immediately after keeperFundingTx.
  let broadcastSignatures: Record<string, unknown> = {};
  let attempts = 0;

  while (true) {
    if (attempts++ > 3) throw new Error("Too many prepare attempts");

    const { preparedTxs } = await fetch(`${API_BASE}/api/v1/transfers/${id}/prepare`, {
      method: "POST",
      headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
    }).then(r => r.json());

    if (preparedTxs.resume?.nothingToDo) break;

    const signed = signPreparedTxs(preparedTxs, keypair);
    const sigs = await broadcastSignedTxs(signed, confirmBroadcast);
    broadcastSignatures = { ...broadcastSignatures, ...sigs };
    if (!preparedTxs.resume?.routeAlreadyDeployed) break;
  }

  // 3. Final confirm-broadcast with all remaining signatures
  await confirmBroadcast(broadcastSignatures);

  // 4. Poll until settled
  while (true) {
    const { transfer: t } = await fetch(`${API_BASE}/api/v1/transfers/${id}`, { headers })
      .then(r => r.json());
    console.log(`  status: ${t.status}  progress: ${t.progress.hopsCompleted}/${t.progress.hopsTotal}`);
    if (["completed", "failed", "expired"].includes(t.status)) return t;
    await new Promise(r => setTimeout(r, 5000));
  }
}
```

***

## Agent context file (CLAUDE.md)

Drop the block below into your project's `CLAUDE.md` (or any system prompt / context file your agent reads). It gives the agent everything it needs to call MultiHopper correctly without hallucinating endpoints or field names.

```markdown theme={null}
# MultiHopper

REST API: https://multihopper.com/api/v1
Auth: x-api-key header — mh_live_... (live) or mh_test_... (test)

## Transfer flow — 3 API calls

### 0. Estimate (optional, no side effects)
POST /transfers/estimate  { tokenMint, amountRaw, tokenDecimals, hops, destinationCount?, arrivalSeconds?, route? }
→ { tier, percentFeeRaw, totalFlatFeeLamports, hopAmountRaw (what recipients get),
    integratorPercentShare, integratorFlatShare, priceSource, sol.requiredSolUpFrontLamports }
Fees = 0.50% of the hop amount + a per-hop charge that ramps with USD value (on-chain schedule).
priceSource "onchain_pool" = exactly what the chain will charge.

### 1. Create
POST /transfers
Required fields: tokenMint, amountRaw, amountTokens, sourceOwner (sender wallet),
  and EXACTLY ONE OF:
    recipientWallet                                  — one recipient
    destinations: [{ wallet, amountRaw }, ...]       — 1–20 recipients; amountRaw values are SHARES
                                                       of the transfer's amountRaw and must sum to it
Optional: hops (3–10), arrivalSeconds, tokenDecimals (default 6), tokenSymbol, tokenPriceUsd, externalId
  OR, instead of hops + arrivalSeconds, a custom route:
    route: { hops: [ { wallet, waitSeconds } | { bundle, waitSeconds }, ... ] }
      bundle = cex | dex | exchanges | kol | contracts | mix (drawn from GET /hop-library at create)
      waitSeconds 20–2592000 = time the funds stay in that hop; the route ends on recipientWallet
      2–9 hops to one recipient, 3–10 with destinations; MH_018 lists every problem at once,
      so POST /transfers/estimate with the same route is a free dry run
  OR routeTemplateId: a saved route (POST /route-templates { name, route }) used as route
→ returns { id, status: "quote", recipientReceivesRaw, destinations?: [{ wallet, amountRaw, status }],
            route: { hops: [{ index, address, label, category, scheduledAt, executedAt, txSignature }] } }

### 2. Prepare
POST /transfers/{id}/prepare
→ returns { transfer, preparedTxs: {
    routeInitTxs[]: { base64 },
    orchestratorInitTx: string,
    sessionInitTxs[]: string,
    keeperFundingTx: string,
    dispersionInitTxs[]: string,     // multi-destination only, else []
    recentBlockhash, lastValidBlockHeight
  }}
MH_040 = the on-chain fee tier moved since the quote → create a new transfer.

Sign each group with the sourceOwner keypair (see signing rules).

BROADCAST ORDER (strict): keeperFundingTx FIRST, then routeInitTxs, then orchestratorInitTx,
then sessionInitTxs, then dispersionInitTxs.
null fields are already confirmed on-chain — skip them.

### 3. Confirm broadcast — call TWICE

First call (immediately after keeperFundingTx, before anything else):
POST /transfers/{id}/confirm-broadcast
{ routeInitSignatures: [], keeperFundingSignature: "..." }

Second call (after all remaining txs are broadcast and confirmed):
POST /transfers/{id}/confirm-broadcast
{ routeInitSignatures[], orchestratorInitSignature?, sessionInitSignatures?, keeperFundingSignature?,
  dispersionInitSignatures? }
Multi-destination: MH_041 = payout binding not on chain yet → broadcast what /prepare still returns,
then confirm again. Nothing starts until it is bound.

keeperFundingSignature is REQUIRED if /prepare emitted a keeperFundingTx. Returns MH_039 if missing.
The two-call pattern prevents double-funding the keeper on resume.

Blockhashes expire ~60 seconds after /prepare. Call /prepare again with a new Idempotency-Key on
expiry; null fields will reflect what is already on-chain.

All POST mutations require an Idempotency-Key header (MH_070 if missing or invalid).

## Signing rules
- keeperFundingTx, routeInitTxs, sessionInitTxs, dispersionInitTxs → VersionedTransaction (v0)
  Add your signature to the correct slot in the existing signatures array.
  Do NOT call sign() or replace all signatures — server has pre-signed ephemeral keys.
- orchestratorInitTx → Legacy Transaction, use partialSign.
- Wait for each group to reach "confirmed" before broadcasting the next.
- Add 3s delay after last routeInitTx and after orchestratorInitTx.

## Polling transfer status
GET /transfers/{id}
→ { status, phase, progress: { hopsCompleted, hopsTotal }, lastError, recovery }

status: quote → awaiting_signature → processing → active → completed | failed | expired | refunded
Multi-destination: stays "active" after the last hop until EVERY destination is paid;
  destinations[].status pending → paid, with payoutSignature.
phase:  quoted → deploying → executing → settled
        (failure: failed | recoverable | rescued | reclaimed | expired)

If phase = "recoverable" (funds locked on-chain):
  POST /transfers/{id}/rescue/prepare → sign txs → POST /transfers/{id}/rescue/confirm

## Compliance (mainnet)
- Routes are screened automatically by the keeper after deploy — no agent action needed.
- A screening fee of 0.002 SOL per screened wallet (mainnet, configured/subject to change) is taken
  at deploy by the /prepare bundle. /estimate quotes it in sol.breakdown.screeningFeeLamports and
  counts it in requiredSolUpFrontLamports (pass arrivalSeconds). It is NOT refunded (clean or
  flagged): it pays for the screen.
- After the final confirm-broadcast the transfer sits in "processing" during the screening/verify
  window, then hops execute. Keep polling.
- A flagged wallet ends the transfer as "refunded": principal returned, screening fee retained.

## Key constraints
- hops must be 3–10
- arrivalSeconds minimum varies by hop count (MH_014 if too low); at most 30 days
- route (custom route) replaces hops + arrivalSeconds; never combine them (MH_018)
- externalId must be unique per integration key (MH_033 on duplicate)
- All POST mutations require Idempotency-Key header

## Common error codes
MH_001 / MH_002  invalid or revoked API key (401)
MH_012           amount below minimum (400)
MH_013           hops out of range — must be 3–10 (400)
MH_014           arrivalSeconds below minimum for hop count (400)
MH_017           destinations can't be paid (cluster/token support, or a share too small after fees) (400)
MH_018           invalid custom route — the message lists every problem by route.hops[i] (400)
MH_019           hop library not available here (devnet): use your own wallets (400)
MH_020           a route.hops bundle has no wallet left for this route (400)
MH_021           routeTemplateId / route template not found (404)
MH_022           route template name already taken (409)
MH_032           funding not completed within timeout (408)
MH_033           duplicate externalId (409)
MH_034           transfer expired (410)
MH_039           keeperFundingSignature required but missing (400)
MH_040           fee tier moved since quote — create a new transfer (409)
MH_041           multi-destination binding not on chain yet — broadcast dispersionInitTxs, confirm again (409)
MH_070           Idempotency-Key header missing or invalid (400)
```

***

## MCP server integration

MultiHopper hosts the API steps as MCP tools at `https://multihopper.com/api/mcp`, authenticated with your
API key (see [MCP servers](/guides/mcp-server)). Your agent adds **one local tool**,
`sign_and_broadcast`, which holds the wallet. The hosted server never sees a key.

| Tool | Where | Wraps |
| - | - | - |
| `list_hop_library` | hosted | `GET /api/v1/hop-library` (wallets a custom route can use) |
| `estimate_transfer` | hosted | `POST /api/v1/transfers/estimate` (with `route`: a dry run of a custom route) |
| `create_transfer` | hosted | `POST /api/v1/transfers` (`recipientWallet` or `destinations`; optional `route` or `routeTemplateId`) |
| `prepare_transfer` | hosted | `POST /api/v1/transfers/:id/prepare` |
| `sign_and_broadcast` | **local** | signs with the `sourceOwner` keypair, broadcasts to RPC |
| `confirm_broadcast` | hosted | `POST /api/v1/transfers/:id/confirm-broadcast` |
| `get_transfer`, `get_transfer_by_external_id`, `list_transfers` | hosted | `GET /api/v1/transfers…` |
| `list/get/create/update/delete_route_template` | hosted | `/api/v1/route-templates` (saved custom routes) |
| `get_usage` | hosted | `GET /api/v1/usage` (your revenue share) |

Rescue and reclaim-rent are not hosted tools. Call `POST /api/v1/transfers/:id/rescue/prepare` and
`/rescue/confirm` over REST, or wrap them yourself.

> [card] [API Reference](/api-reference/introduction)
>
> Full endpoint documentation, error codes, and rate limits.

> [card] [Webhooks](/api-reference/webhooks/events)
>
> Receive real-time transfer lifecycle events instead of polling.

> [card] [Security model](/concepts/security)
>
> Trust assumptions and on-chain guarantees.

> [card] [Keeper network](/concepts/keepers)
>
> How keepers execute hops after broadcast.


# Custom routes
Source: https://dev-docs.multihopper.com/guides/custom-routes

Choose every hop of a route: your own wallets, or wallets drawn from the hop library

By default a transfer's route is chosen for you: you pass `hops` and `arrivalSeconds`, and MultiHopper
picks the wallets and spaces them out. With a **custom route** you choose them yourself. You pass
`route.hops`, and each hop is either:

* **a wallet you name:** `{ "wallet": "<address>", "waitSeconds": 120 }`;
* **a wallet drawn from the [hop library](/api-reference/hop-library):** `{ "bundle": "cex", "waitSeconds": 300 }`. The draw is random and happens when the transfer is created.

`waitSeconds` is how long the funds stay in that wallet before they move on.

```json theme={null}
"route": {
  "hops": [
    { "bundle": "cex", "waitSeconds": 120 },
    { "wallet": "DQTf1yf1YM4B48PqJyQ53SEWGDM6ib4YBV7P3wm2MCxj", "waitSeconds": 300 },
    { "bundle": "kol", "waitSeconds": 600 }
  ]
}
```

A custom route works for one `recipientWallet` and for [several `destinations`](/guides/multi-destination).
The rest of the flow does not change: estimate → create → prepare → sign and broadcast → confirm-broadcast.

> [!WARNING]
>
> A custom route chooses which wallets the funds pass through. It does **not** make a transfer
> untraceable. Every hop is an ordinary on-chain transfer that anyone can follow. Library wallets are
> well-known public addresses, and the route's hop list is public.

## How a route runs

The first hop receives the funds as soon as the route starts. Each later hop receives them when the
waits before it have passed. To one recipient, the route **ends on the recipient**: it is added
as the last hop and is paid once every wait has passed. Paying several destinations, the route ends on
your last hop, and the destinations are paid from there.

```
route.hops:  [ A wait 120 ]  →  [ B wait 300 ]  →  [ C wait 600 ]  →  recipient
time (s):        0                 120               420               1020
```

The route takes the sum of its waits (here 1,020 seconds), so you do not pass `hops` or
`arrivalSeconds`. The schedule starts when you call `/prepare`. If you prepare later than the quote
was made, every hop moves by the same amount, so no wait gets shorter. The times go on chain when you
broadcast, so sign and broadcast promptly after `/prepare`: a hop whose time has already passed runs
as soon as it can. On compliance-enabled networks, hops start once the route has passed its
screen, which usually takes a few seconds.

Hop wallets never sign anything: each one receives the route's wrapped token for its wait, and
the program moves it on.

## Rules

Every rule is checked before anything is created. Every problem comes back at once, in one `MH_018`
error that names the offending `route.hops[i]`. A request that is malformed (an invalid address, a
wait outside 20 seconds to 30 days, an unknown bundle, an extra field, more than 10 hops) is refused
first with a `BAD_REQUEST` error naming the first such field.

| Rule | |
| - | - |
| Number of hops | 2–9 to one recipient (the recipient makes 3–10 on chain); 3–10 when paying several destinations |
| `waitSeconds` | a whole number from 20 to 2,592,000 (30 days) |
| Whole route | the waits add up to at most 30 days |
| Never a hop | the sender (`sourceOwner`), the recipient, a destination, a protocol account (system and token programs, MultiHopper's programs and accounts), or a wallet already on the route |
| Last hop, several destinations | a regular wallet: not a program-derived address or a program. A `contracts` bundle cannot be last |
| Recipient | a regular wallet, because the route ends on it |
| Not combined with | `hops` or `arrivalSeconds`: the route sets both |

A middle hop can be any valid address, programs and program-derived addresses included. A library
draw never repeats a wallet that is already on the route, and never picks the sender, the recipient
or a destination.

## 1. Look at the library (optional)

```bash theme={null}
curl https://multihopper.com/api/v1/hop-library?bundle=cex \
  -H "x-api-key: $MH_KEY"
```

The response lists the wallets, each with its `label`, `category` and `canEndRoute`, plus every
bundle and how many wallets it has:

| Bundle | Draws from |
| - | - |
| `cex` | centralised-exchange wallets |
| `dex` | DEX accounts |
| `exchanges` | `cex` and `dex` |
| `kol` | KOL wallets |
| `contracts` | smart contracts (middle hops only) |
| `mix` | every category |

You can also name a library wallet directly as `{ "wallet": "<its address>" }`. The library is not
served on devnet (`MH_019`): build devnet routes from your own wallets.

## 2. Estimate: a free dry run

Send the same `route` to `/estimate`. It checks every rule that does not need the sender's, the
recipient's or the destinations' addresses, and prices the route's real hop count:

```bash theme={null}
curl -X POST https://multihopper.com/api/v1/transfers/estimate \
  -H "x-api-key: $MH_KEY" -H "Content-Type: application/json" \
  -d '{ "tokenMint": "So11111111111111111111111111111111111111112",
        "amountRaw": "1000000000", "tokenDecimals": 9,
        "route": { "hops": [
          { "bundle": "cex", "waitSeconds": 120 },
          { "wallet": "DQTf1yf1YM4B48PqJyQ53SEWGDM6ib4YBV7P3wm2MCxj", "waitSeconds": 300 },
          { "bundle": "kol", "waitSeconds": 600 } ] } }'
```

The response adds `route`: the hops on chain and how long the route takes.

```json theme={null}
"route": { "hopCount": 4, "arrivalSeconds": 1020 }
```

Add `destinationCount` to price a route paying several destinations. Then the last hop is checked as
the route's end, and there is no recipient hop.

## 3. Create

Pass `route` instead of `hops` and `arrivalSeconds`:

```bash theme={null}
curl -X POST https://multihopper.com/api/v1/transfers \
  -H "x-api-key: $MH_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{ "tokenMint": "So11111111111111111111111111111111111111112",
        "amountRaw": "1000000000", "amountTokens": "1", "tokenDecimals": 9,
        "sourceOwner": "<your wallet>",
        "recipientWallet": "7pBqizvE8vQZ29F49NWSu9cho3s7M9SqJyNN1UoQyQ2u",
        "externalId": "order_12345",
        "route": { "hops": [
          { "bundle": "cex", "waitSeconds": 120 },
          { "wallet": "DQTf1yf1YM4B48PqJyQ53SEWGDM6ib4YBV7P3wm2MCxj", "waitSeconds": 300 },
          { "bundle": "kol", "waitSeconds": 600 } ] } }'
```

The response's `route.hops` shows the route as it will run, with the library draws filled in:

```json theme={null}
"route": {
  "hops": [
    { "index": 0, "address": "64Cu…FErF", "label": "OKX Hot Wallet 10", "category": "cex", "scheduledAt": "2026-10-21T09:00:00.000Z", "executedAt": null, "txSignature": null },
    { "index": 1, "address": "DQTf…MCxj", "label": null, "category": null, "scheduledAt": "2026-10-21T09:02:00.000Z", "executedAt": null, "txSignature": null },
    { "index": 2, "address": "…", "label": "…", "category": "kol", "scheduledAt": "2026-10-21T09:07:00.000Z", "executedAt": null, "txSignature": null },
    { "index": 3, "address": "7pBq…QyQ2u", "label": null, "category": null, "scheduledAt": "2026-10-21T09:17:00.000Z", "executedAt": null, "txSignature": null }
  ]
}
```

`hops` and `arrivalSeconds` on the transfer are the route's own: here 4 and 1,020.

**Retries.** Re-sending the same `externalId` with the same `route` returns the transfer you already
have. A `bundle` hop matches any wallet of that bundle, so the request still matches after the draw.
The same `externalId` with a different route returns `MH_033`.

## 4. Prepare, broadcast, confirm, track

These steps are the same as for any transfer: see the [quickstart](/quickstart). `/prepare` restarts the
schedule from that moment (see [How a route runs](#how-a-route-runs)).
[`GET /transfers/{id}`](/api-reference/transfers/get) returns `route.hops`, and each hop's
`executedAt` and `txSignature` fill in as it runs.

## Save and reuse a route

Save a route once, under a name, and reuse it with `routeTemplateId` in place of `route`:

```bash theme={null}
curl -X POST https://multihopper.com/api/v1/route-templates \
  -H "x-api-key: $MH_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{ "name": "exchange-hop", "route": { "hops": [
          { "bundle": "cex", "waitSeconds": 120 },
          { "wallet": "DQTf1yf1YM4B48PqJyQ53SEWGDM6ib4YBV7P3wm2MCxj", "waitSeconds": 300 },
          { "bundle": "kol", "waitSeconds": 600 } ] } }'
```

The response's `id` is the `routeTemplateId`. Each transfer copies the template's hops and draws its
own library wallets, so editing the template later changes only the transfers created after the edit.
A template can be used with `recipientWallet`, with `destinations`, or with both; its `usableFor` says
which. See [Route templates](/api-reference/route-templates).

> [!NOTE]
>
> The same `externalId` with the same `routeTemplateId` returns the transfer you already have, unless
> the template's hops changed in between. Then the request no longer matches the transfer, and it
> returns `MH_033`.

## Costs

A custom route is priced like any route with the same number of hops. On compliance-enabled
networks every hop is screened when the route starts, and the screening fee is per wallet. Each hop
also costs about 0.0019 SOL of token-account rent, which is not refunded. `/estimate` with your
`route` quotes all of it.

## Errors

| Code | When |
| - | - |
| `BAD_REQUEST` | `route` is malformed: an invalid address, a wait out of range, an unknown bundle, an extra field. Names the first such field. |
| `MH_018` | The route breaks a rule. The message lists every problem, each naming its `route.hops[i]`. |
| `MH_019` | A `bundle` hop, or `GET /hop-library`, where the library is not served (devnet). |
| `MH_020` | A bundle has no wallet left that the route can use, for example when every one is already on the route. |
| `MH_021` | `routeTemplateId` names no template of your integration. |
| `MH_033` | The `externalId` exists with a different route. |

```json theme={null}
{ "error": { "code": "MH_018",
  "message": "Invalid custom route — route.hops[1]: DQTf…MCxj is the sender (sourceOwner); it cannot also be a hop; route.hops[2]: 7pBq…QyQ2u is the recipient; the route already ends on it",
  "requestId": "…" } }
```

## For AI agents

An agent can build routes with the same calls, as tools of the [MultiHopper MCP server](/guides/mcp-server):
`list_hop_library`, then `estimate_transfer` with the route until it passes, then `create_transfer`
with the same `route` (or `create_route_template` once and `routeTemplateId` after). Because `MH_018`
lists every problem at once, one estimate round shows the agent everything to fix. The server never
holds a wallet key: the agent's own wallet signs what `prepare_transfer` returns.


# EVM chains
Source: https://dev-docs.multihopper.com/guides/evm-chains

Private transfers on EVM chains with the same API key: MultiHopper builds every transaction, you sign and broadcast

One API key works on every chain. On EVM chains, MultiHopper **builds every transaction** of a transfer and you
**sign and broadcast** them with your own wallet, the same way as on Solana. You need no SDK and no MultiHopper code:
any language with an EVM wallet library works, and so does an AI agent. MultiHopper never holds a key.

> [!NOTE]
>
> **Chains:** BNB Chain (native BNB) on [production](/concepts/environments). On devnet: BNB Chain testnet, Arbitrum
> Sepolia and Robinhood Chain testnet, with `mh_test_` keys. Call [`GET /chains`](/api-reference/evm#list-chains) to
> see exactly what your key can use, with each asset's minimum.

## How it works

An EVM transfer is a **settlement route**. Your amount is split across 3–8 *chambers*: shared pools that hold the
funds of many routes at once. A claim token walks through the route's hops. At the last hop, every chamber pays the
destination in one transaction. The route contract can pay only the destination it was created for, or refund only
your committed refund address.

You run it in **three rounds**. In each round you ask for the transactions, sign them, broadcast them, and report the
hashes:

**1. Round 1: fund and prepay**

Your wallet pays the compliance screening fee and prepays the keeper. With route wallets, it funds them first.
Both payments are made **before** screening and are not refunded.

**2. Round 2: create**

MultiHopper screens every wallet of the route and obtains the compliance permit. You sign the transaction that
creates the route with that permit.

**3. Round 3: admit**

You sign the transaction that puts the amount, plus the protocol fee, into the route.

**4. Delivery**

Keepers walk the claim through its hops on schedule. The destination receives the **exact** amount.

Every response has a `next` field that says what to call next. Follow it and you cannot get the order wrong. It ends
with `none`: after delivery, or, if you used route wallets, after it has sent you to `recover` their unused gas.

## Quickstart

**1. Create the transfer**

```bash theme={null}
curl -X POST https://devnet.multihopper.com/api/v1/evm/transfers \
  -H "x-api-key: $MH_API_KEY" -H "content-type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{
    "flow": "prepared",
    "chain": "bnb-testnet",
    "asset": "native",
    "amountRaw": "100000000000000",
    "hops": 2,
    "payer": "0xYourWallet",
    "destination": "0xRecipient"
  }'
```

The response has the fees, what your payer needs (`prepared.payerNeeds`), who the payments go to (`recipients`), the
route's public `plan` and its **openings**. Store the openings: they are returned only once (see
[Non-custodial](#non-custodial-by-construction)). Retrying with the same `Idempotency-Key` returns the same response
([idempotency](/api-reference/introduction#idempotency)).

**2. Prepare, sign, broadcast, confirm**

```bash theme={null}
curl -X POST https://devnet.multihopper.com/api/v1/evm/transfers/42/prepare -H "x-api-key: $MH_API_KEY"
```

Sign each returned transaction with the wallet in its `signer` field, and broadcast it to your own RPC, in `order`,
waiting for each receipt before the next. Then report the hashes:

```bash theme={null}
curl -X POST https://devnet.multihopper.com/api/v1/evm/transfers/42/confirm-broadcast \
  -H "x-api-key: $MH_API_KEY" -H "content-type: application/json" \
  -d '{"transactions": [{"id": "pay-screening", "hash": "0x…"}, {"id": "pay-keeper", "hash": "0x…"}]}'
```

**3. Repeat for rounds 2 and 3, then poll**

When `next.action` is `done`, poll [`GET /evm/transfers/{id}`](/api-reference/evm#get-a-transfer) until `status` is
`completed`. With route wallets, `next` then says `recover`: sweep their unused gas back.

### Signing a prepared transaction

Every field of `tx` is set: chain id, nonce, fees and gas. Sign it exactly as given. In Python, with
[eth-account](https://pypi.org/project/eth-account/):

```python theme={null}
from eth_account import Account

def sign(account, tx):
    fields = {"chainId": tx["chainId"], "nonce": tx["nonce"], "to": tx["to"], "value": int(tx["value"]),
              "data": tx["data"], "gas": int(tx["gas"])}
    if tx["type"] == "eip1559":
        fields |= {"type": 2, "maxFeePerGas": int(tx["maxFeePerGas"]), "maxPriorityFeePerGas": int(tx["maxPriorityFeePerGas"])}
    else:
        fields["gasPrice"] = int(tx["gasPrice"])
    raw = account.sign_transaction(fields).raw_transaction
    return "0x" + raw.hex().removeprefix("0x")  # broadcast with eth_sendRawTransaction
```

`tx.serialized` is the same transaction, RLP-encoded and unsigned, for signers that take raw bytes. Ethers, viem,
web3.py and Foundry's `cast` all sign these fields directly.

> [!TIP]
>
> Some public RPCs block HTTP clients with no `User-Agent` header (Python's default one included). Set one on your RPC
> requests.

## Route wallets

By default your payer signs every transaction. You can pass up to three **fresh** wallets (never used before) that you
control in `routeWallets`. The route then names them instead of your payer. Two roles matter: the **conductor** pays
the fees and sends the `create`; the **creator** (`plan.creator`) puts the amount into the route with `admit`.

| `routeWallets` | Who signs | Transactions (native coin) |
| - | - | - |
| none | your payer | 4 |
| `[w]` | your payer funds `w`, then `w` signs the rest | 5 |
| `[conductor, creator]` | your payer funds both; the conductor creates, the creator admits | 6 |
| `[funder, conductor, creator]` | your payer funds the funder, which funds the other two | 7 |

> [!WARNING]
>
> Route wallets keep your payer's address **off the route contract**. They are **not a privacy feature**. Each one is
> funded by a plain transfer from your payer, and the amounts match, so anyone following the money links them at once.
> Also set `refundTo` if the payer should not appear even on a refund: it defaults to the payer, committed as a hash
> and revealed only if the route is ever refunded.

Round 1's transactions depend on this choice:

| `routeWallets` | Round 1 | Round 2 | Round 3 |
| - | - | - | - |
| none | `pay-screening`, `pay-keeper` | `create` | `admit` |
| `[w]` | `fund`, `pay-screening`, `pay-keeper` | `create` | `admit` |
| `[conductor, creator]` | `forward-conductor`, `pay-screening`, `pay-keeper` | `forward-creator`, `create` | `admit` |
| `[funder, conductor, creator]` | `fund`, `forward-conductor`, `pay-screening`, `pay-keeper` | `forward-creator`, `create` | `admit` |

A token transfer adds `fund-token` and `forward-creator-token` where the token moves, and `approve` before `admit`.

## Fees and what your payer needs

| | Paid in | When | |
| - | - | - | - |
| Protocol fee | the asset | round 3, with the amount | On top of the amount. Half goes to your [rewards wallet](#revenue-share), on chain. |
| Screening fee | native coin | round 1 | Paid before screening. Not refunded, even if the route is denied. |
| Keeper prepayment | native coin | round 1 | Pays the keeper for the route's steps. Not refunded, even if the route is denied. |
| Gas | native coin | each round | Your own transactions, budgeted at up to 2× today's gas price. |

`prepared.payerNeeds` is the total your payer must hold. Gas is budgeted generously: up to 2× today's price, at gas
limits that include a safety margin for L1 posting costs on L2 chains. Unused gas is never charged.

* **No route wallets:** the unused budget simply stays with your payer.
* **With route wallets:** it stays in them, often half or more of what they were funded with. After delivery, `next`
  sends you to [`recover`](/api-reference/evm#recover) to sweep it back. A little dust always remains on fee-market
  chains, because the chain charges less than the fee offered.

[`POST /evm/quote`](/api-reference/evm#quote) gives `prepared.payerNeedsByRouteWallets`, the same total for 0–3 route
wallets, before you create anything. Without `chambers` it prices 8, the most a transfer can pick, so it is a safe
amount to fund the payer with.

## Non-custodial by construction

* **You sign everything.** MultiHopper builds transactions but never holds a key and never signs one.
* **Every broadcast is checked.** A round only advances when each hash you report is the prepared transaction: same
  sender, recipient, value and calldata. Anything else is refused (`MH_117`).
* **The route can only pay what it committed to.** Its hops, destination and refund address are fixed as hashes when
  it is created. No admin key can redirect a live route: routes are immutable contracts, and the chambers have no
  owner.
* **You can verify and refund without us.** See [Verify the route](#verify-the-route) below.
* **You can check who you pay.** `recipients.feeTreasury` is the screening fee's recipient: confirm it on chain with
  `feeTreasury()` on `recipients.protocolConfig`. `recipients.keeper` is the wallet that sends your route's steps.

MultiHopper does keep the openings, encrypted, until the permit service has stored them for the keeper. The keeper
needs them to deliver the route.

### Verify the route

`plan` is what the `create` transaction commits on chain, and `openings` are the addresses and salts behind it. Each
hop `i`, counted from `0` (the last one is the destination), must satisfy:

```text theme={null}
plan.path[i] = keccak256(abi.encode(
  "MH_SETTLEMENT_RECIPIENT_V1", chainId, plan.asset, plan.creator, plan.recoveryCommitment, plan.routeContext,
  plan.principal, plan.deadline, plan.key.x, plan.key.y, i, opening.to, opening.salt))
// types: string, uint256, address, address, bytes32, bytes32, uint256, uint256, uint256, uint256, uint256, address, bytes32
```

The openings are `openings.waypoints[i]` for the hops before the destination, then `openings.destination`. The refund
address must satisfy:

```text theme={null}
plan.recoveryCommitment = keccak256(abi.encode(
  "MH_SETTLEMENT_RECOVERY_V1", chainId, plan.asset, plan.creator, plan.principal, plan.deadline, plan.routeContext,
  openings.refund.to, openings.refund.salt))
// types: string, uint256, address, address, uint256, uint256, bytes32, address, bytes32
```

`plan.principal` is your `amountRaw` (the sum of `plan.parts`), and `plan.asset` is the zero address for the native
coin.

The `create` transaction's calldata carries this same plan, so decode it before signing round 2. It calls the factory
(`recipients.factory`) with one of:

```text theme={null}
createSettlementRoute(Plan plan, Permit permit)                                  // selector 0xf1c283e7
createSettlementRouteWithProvider(Plan plan, address provider, Permit permit)    // selector 0x233c1c21, when your rewards wallet is set
Plan   = (address asset, address creator, bytes32 recoveryCommitment, bytes32 routeContext, bytes32 terminalCommitment,
          uint256 deadline, uint256[] parts, bytes32[] path, (uint256 x, uint256 y) key)
Permit = (uint256 nonce, uint256 expiry, bytes signature)
```

`provider` is your rewards wallet, and the permit's `expiry` is `next.expiresAt`.

**Refund it yourself.** If the route is not delivered by its deadline, anyone can call `abortExpired()` on the route
(`transfer.routeAddress`). Then call `recover(uint256 index, address to, bytes32 salt)` once per chamber, with
`index` from `0` to `transfer.chambers - 1`, `to = openings.refund.to` and `salt = openings.refund.salt`. Each call
pays that chamber's share to your refund address and nowhere else. The keeper normally does this for you.

## Timing

The first hop happens 10–15 minutes after you create the transfer (10 minutes of lead time, then the keeper's next
run). That leaves time to run the three rounds. Delivery usually completes within 20 minutes of creation.

* **Round 2:** broadcast the create before `next.expiresAt` (the permit's expiry, about 15 minutes after you prepare
  round 2).
* **Round 3:** admit the amount before the route's `deadline` (`prepared.deadline`, an hour after its last scheduled
  hop).
* **Arrival time:** pass `timing: { "arrivalAt": <unix seconds> }` to spread the hops so the destination is paid at
  that time. Or pass `timing: { "holdSeconds": [...] }` to set each wait.

## If something goes wrong

| Situation | What happens | What to do |
| - | - | - |
| A transaction is pending | `confirm-broadcast` answers `next.action: confirm` | Send the same hashes again after `retryAfterSeconds`. If it stays stuck, replace it yourself (same nonce, higher fee) and report the new hash. |
| The payments need more confirmations | `prepare` answers `next.action: wait` | Call `prepare` again after `retryAfterSeconds`. |
| Screening denies a wallet (`MH_110`) | The transfer fails before any route exists. | Only the screening fee and keeper prepayment are spent. With route wallets, call `recover` to sweep them back. |
| The permit expired before the create (`MH_119`) | The transfer fails. | Call `recover`, then start a new transfer. |
| A transaction reverted (`MH_118`) | The round does not advance. | Call `prepare` again, or `recover` with `abandon: true`. |
| A route cannot finish (the keepers stop) | It expires at its deadline. | It is refunded on chain to your refund address: by the keeper, or by you with your openings. |

## Revenue share

Set an EVM rewards wallet once with [`PUT /evm/rewards-wallet`](/api-reference/evm#rewards-wallet). Every route you
create afterwards names it as the route's **provider**, and half of the protocol fee is paid to it **on chain**, in
the same transaction that admits the amount. Only MultiHopper can bind a provider to a route: the compliance permit
names it and the contracts check it.

## For AI agents

The [MultiHopper MCP server](/guides/mcp-server) exposes every step as a tool: `evm_create_transfer`, `evm_prepare`,
`evm_confirm_broadcast`, `evm_get_transfer` and `evm_recover`. An agent runs the transfer by following `next` in each
response. It signs with its own wallet tooling, because the server never sees a key.

## Limits

* **Assets:** each chain's canonical assets only (`GET /chains`). On production: native BNB.
* **Quote vs. transfer:** a transfer picks 3–8 chambers at random; the quote prices 8 unless you pass `chambers`. Pass
  the same `chambers` to both to compare like for like. The keeper prepayment is an estimate for a sample schedule.
* **Hops:** 1 to the chain's `hops.max`. **Chambers:** 3–8 (default random). **Duration:** up to 30 days.
* **One destination** per transfer. Several destinations and the hop library are Solana-only for now.
* **Webhooks** do not fire for EVM transfers yet: poll `GET /evm/transfers/{id}`.


# MCP servers
Source: https://dev-docs.multihopper.com/guides/mcp-server

Connect AI agents to MultiHopper: the API server acts, the docs server reads

MultiHopper runs two hosted **Model Context Protocol (MCP)** servers:

| | API server | Docs server |
| - | - | - |
| URL | `https://multihopper.com/api/mcp` | `https://dev-docs.multihopper.com/mcp` |
| Does | estimates, creates and tracks transfers, builds custom routes, saves route templates | searches and reads these docs and the OpenAPI spec |
| Auth | your API key | none |

Connect both: the agent reads how the API works from the docs server and calls it through the API server.

## The API server

```
https://multihopper.com/api/mcp
```

It uses the Streamable HTTP transport and is stateless: there is no session, and no server-initiated
stream. Authenticate with your API key in the `x-api-key` header, or as `Authorization: Bearer <key>`.
Each tool calls one REST endpoint with your key. Its rules, rate limits, `Idempotency-Key` handling and
error codes are the API's own. An API error comes back as a tool result with `isError: true` and the
API's `{ "error": { "code", "message" } }` body.

> [!WARNING]
>
> **The server never holds a wallet key.** `prepare_transfer` returns **unsigned** transactions. Your
> agent signs them with the `sourceOwner` wallet and broadcasts them itself (see
> [signing](/guides/agentic-integration#transaction-signing)), then calls `confirm_broadcast`. An API key
> alone cannot move funds, but it can create transfers and route templates in your integration. Keep it
> secret like any credential.

### Connect

> [accordion] Claude Code
>
> ```bash theme={null}
> claude mcp add --transport http multihopper https://multihopper.com/api/mcp \
>   --header "x-api-key: $MH_KEY"
> ```

> [accordion] Claude Desktop
>
> In `claude_desktop_config.json`:
>
> ```json theme={null}
> {
>   "mcpServers": {
>     "multihopper": {
>       "command": "npx",
>       "args": ["-y", "mcp-remote", "https://multihopper.com/api/mcp", "--header", "x-api-key:${MH_KEY}"],
>       "env": { "MH_KEY": "mh_live_..." }
>     }
>   }
> }
> ```

> [accordion] Cursor
>
> In `~/.cursor/mcp.json` (or the project's `.cursor/mcp.json`):
>
> ```json theme={null}
> {
>   "mcpServers": {
>     "multihopper": {
>       "url": "https://multihopper.com/api/mcp",
>       "headers": { "x-api-key": "mh_live_..." }
>     }
>   }
> }
> ```

> [accordion] VS Code (Copilot)
>
> In `.vscode/mcp.json`. VS Code prompts for the key once and stores it:
>
> ```json theme={null}
> {
>   "inputs": [
>     { "type": "promptString", "id": "mh-key", "description": "MultiHopper API key", "password": true }
>   ],
>   "servers": {
>     "multihopper": {
>       "type": "http",
>       "url": "https://multihopper.com/api/mcp",
>       "headers": { "x-api-key": "${input:mh-key}" }
>     }
>   }
> }
> ```

> [accordion] Any MCP client
>
> POST JSON-RPC 2.0 to `https://multihopper.com/api/mcp` with your key in `x-api-key`. Supported
> protocol versions: `2025-06-18`, `2025-03-26` and `2024-11-05`. `initialize` and `tools/list` work
> without a key; every `tools/call` needs one.

### Tools

| Tool | Calls | |
| - | - | - |
| `list_hop_library` | `GET /hop-library` | Wallets a custom route can use, and its bundles |
| `estimate_transfer` | `POST /transfers/estimate` | Fees and required SOL; with `route`, a free dry run of a custom route |
| `create_transfer` | `POST /transfers` | One recipient or up to 20 destinations; `route` or `routeTemplateId` optional |
| `prepare_transfer` | `POST /transfers/{transferId}/prepare` | Unsigned transactions, for your wallet to sign and broadcast |
| `confirm_broadcast` | `POST /transfers/{transferId}/confirm-broadcast` | Report signatures; the keeper takes over |
| `get_transfer` | `GET /transfers/{transferId}` | Status, phase, hops, payouts |
| `get_transfer_by_external_id` | `GET /transfers/by-external/{externalId}` | The same, by your `externalId` |
| `list_transfers` | `GET /transfers` | Your transfers |
| `list_route_templates`, `get_route_template` | `GET /route-templates[/{templateId}]` | Your saved routes |
| `create_route_template`, `update_route_template`, `delete_route_template` | `POST` / `PATCH` / `DELETE /route-templates` | Save, change and delete routes |
| `get_usage` | `GET /usage` | Volume and revenue share |
| `list_chains` | `GET /chains` | Solana and the EVM chains your key can use |
| `evm_quote` | `POST /evm/quote` | Fees for an EVM transfer |
| `evm_create_transfer` | `POST /evm/transfers` | A prepared EVM transfer; returns the route's openings once |
| `evm_prepare` | `POST /evm/transfers/{transferId}/prepare` | This round's unsigned transactions, for your wallets to sign and broadcast |
| `evm_confirm_broadcast` | `POST /evm/transfers/{transferId}/confirm-broadcast` | Report the hashes; the next round follows |
| `evm_get_transfer`, `evm_list_transfers` | `GET /evm/transfers[/{transferId}]` | Status, round, next step, route state |
| `evm_recover` | `POST /evm/transfers/{transferId}/recover` | Sweep route wallets back after a failure |

Each tool's input schema is built from the [OpenAPI spec](/api-reference/introduction), so its fields
are the endpoint's fields. Mutating tools take an optional `idempotencyKey`. Send the same key to retry
a call safely. Without one, a new key is generated, so a retried call runs again. For
`create_transfer`, an `externalId` also makes retries safe.

### A typical agent run

1. `list_hop_library` → choose wallets or bundles.
2. `estimate_transfer` with `route` → fix what `MH_018` lists until it passes, and check
   `sol.requiredSolUpFrontLamports`.
3. `create_transfer` with the same `route` and an `externalId`. Or save it first with
   `create_route_template` and pass `routeTemplateId`.
4. `prepare_transfer` → sign and broadcast with your wallet, in the order the tool describes.
5. `confirm_broadcast`, then `get_transfer` until `status` is `completed`.

On an EVM chain, the same agent follows each response's `next`:

1. `evm_create_transfer` with `flow: "prepared"`, your payer and the destination. Store the returned `openings`.
2. `evm_prepare` → sign each transaction with the wallet in `signer`, broadcast it, and wait for its receipt.
3. `evm_confirm_broadcast` with the hashes. Repeat steps 2 and 3 for rounds 2 and 3.
4. `evm_get_transfer` until `status` is `completed`.

## The docs server

The documentation is available as a hosted MCP server too. Connect any MCP-compatible AI client to
search docs, read API references, and explore code examples in real time.

```
https://dev-docs.multihopper.com/mcp
```

***

### Connect the docs server

> [accordion] Claude Desktop
>
> Open `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) and add:
>
> ```json theme={null}
> {
>   "mcpServers": {
>     "multihopper-docs": {
>       "command": "npx",
>       "args": ["-y", "mcp-remote", "https://dev-docs.multihopper.com/mcp"]
>     }
>   }
> }
> ```
>
> Restart Claude Desktop. The `search_multi_hopper` and `query_docs_filesystem_multi_hopper` tools will be available in every conversation.

> [accordion] Cursor
>
> Open **Cursor Settings → MCP** and add a new server:
>
> * **Name:** `multihopper-docs`
> * **URL:** `https://dev-docs.multihopper.com/mcp`
>
> Or run the Mintlify install command in your terminal:
>
> ```bash theme={null}
> npx mcp add dev-docs.multihopper.com
> ```

> [accordion] VS Code (Copilot)
>
> Add to your `.vscode/mcp.json` or user settings:
>
> ```json theme={null}
> {
>   "servers": {
>     "multihopper-docs": {
>       "type": "sse",
>       "url": "https://dev-docs.multihopper.com/mcp"
>     }
>   }
> }
> ```

> [accordion] Any MCP client
>
> The server uses the standard **SSE transport**. Point your client at:
>
> ```
> https://dev-docs.multihopper.com/mcp
> ```
>
> No authentication is required for public documentation pages.

***

### Docs server tools

#### `search_multi_hopper`

Searches across the MultiHopper knowledge base to find relevant information, code examples, API references, and guides.

Use this tool for broad or conceptual queries — e.g. *"how does the orchestrator work"*, *"what is keeperFundingTx"*, or *"error MH_039"*. Returns contextual snippets with titles and links to the source pages.

**Example prompts that trigger this tool:**

* "How do I estimate fees before creating a transfer?"
* "What is the broadcast order for prepared transactions?"
* "What does phase `recoverable` mean?"
* "How do I build a custom route through exchange wallets?"

***

#### `query_docs_filesystem_multi_hopper`

Runs read-only shell-style queries against a virtualized filesystem containing all MultiHopper documentation pages and the OpenAPI spec.

Use this tool when you need **exact content** from a specific page, regex matches across the docs, or structural exploration.

**Supported commands:** `rg`, `grep`, `find`, `tree`, `ls`, `cat`, `head`, `tail`, `stat`, `wc`, `sort`, `uniq`, `cut`, `sed`, `awk`, `jq`

**Useful commands:**

```bash theme={null}
# See the full docs structure
tree / -L 2

# Read a specific page
head -100 /quickstart.mdx
cat /api-reference/transfers/prepare.mdx

# Search for a keyword across all docs
rg -il "keeperFundingTx" /

# Show lines around a match with context
rg -C 3 "MH_039" /api-reference/

# List all OpenAPI endpoints
cat /api-reference/openapi.json | jq '.paths | keys'

# Read multiple pages in one call
head -80 /quickstart.mdx /guides/agentic-integration.mdx
```

> [!NOTE]
>
> Each call is **stateless** — the working directory always resets to `/`. Chain commands with `&&` or use absolute paths if you need to navigate a subdirectory.

***

### Example: reading the docs

Here's how an AI agent would use both tools to answer *"how do I sign and broadcast a prepared transfer?"*:

1. **`search_multi_hopper`** — `"sign broadcast prepared transactions"` → finds `/guides/agentic-integration` and `/api-reference/transfers/prepare`
2. **`query_docs_filesystem_multi_hopper`** — `head -150 /guides/agentic-integration.mdx` → reads the full signing code examples

The search tool narrows scope; the filesystem tool reads the full page. Use them together.

> [card] [Agentic Integration Guide](/guides/agentic-integration)
>
> Full guide for autonomous agents — signing, broadcasting, and the complete TypeScript/Python loop.

> [card] [API Reference](/api-reference/introduction)
>
> All endpoints, error codes, and rate limits.


# Multi-destination transfers
Source: https://dev-docs.multihopper.com/guides/multi-destination

Pay several wallets from one route

> [!NOTE]
>
> Send exactly one of `recipientWallet` or `destinations`, never both.

One transfer can pay up to **20 wallets**. You pass `destinations` instead of `recipientWallet`, and the route pays each destination its share after the last hop.

It costs noticeably less than one route per recipient. Most of a route's cost is per **hop**, not per destination, so an extra destination adds only its payout transactions and a small, refundable step account.

## How it differs from a single recipient

| | Single recipient | Multi-destination |
| - | - | - |
| Request | `recipientWallet` | `destinations: [{ wallet, amountRaw }]` |
| Last hop | pays the recipient | a decoy; the destinations are paid afterwards |
| `/prepare` | no dispersion txs | adds `dispersionInitTxs` |
| `completed` | when the last hop lands | when **every** destination has been paid |

No destination is written into the route's hop list. Each one is paid from an on-chain commitment after the route finishes.

> [!WARNING]
>
> This is **not** an anonymity guarantee. Payouts are ordinary on-chain transfers, and anyone
> analysing the chain can observe them. What changes is that the destinations never appear in the
> route's published hop list.

## 1. Estimate

Pass `destinationCount` so the SOL estimate includes the payout accounts:

```bash theme={null}
curl -X POST https://multihopper.com/api/v1/transfers/estimate \
  -H "x-api-key: $MH_KEY" -H "Content-Type: application/json" \
  -d '{ "tokenMint": "So11111111111111111111111111111111111111112",
        "amountRaw": "1000000000", "tokenDecimals": 9, "hops": 3,
        "destinationCount": 2 }'
```

`sol.breakdown.dispersionRentLamports` is the extra rent. It comes back when the step accounts close.

## 2. Create

Each destination's `amountRaw` is its **share of the transfer's `amountRaw`**, and the shares must sum to it exactly. Fees come off the total once, and each destination receives its proportional share of what's left (the hop amount):

```bash theme={null}
curl -X POST https://multihopper.com/api/v1/transfers \
  -H "x-api-key: $MH_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{ "tokenMint": "So11111111111111111111111111111111111111112",
        "amountRaw": "1000000000", "amountTokens": "1", "tokenDecimals": 9,
        "sourceOwner": "<your wallet>", "hops": 3, "arrivalSeconds": 600,
        "destinations": [
          { "wallet": "7pBqizvE8vQZ29F49NWSu9cho3s7M9SqJyNN1UoQyQ2u", "amountRaw": "600000000" },
          { "wallet": "3UdgSTpcUbiBSmgdPBiVHRMbcDS731kMT6bAQQZgE3c4", "amountRaw": "400000000" }
        ] }'
```

The response lists what each destination will receive. Their amounts sum exactly to `recipientReceivesRaw`:

```json theme={null}
"recipientWallet": null,
"destinationCount": 2,
"recipientReceivesRaw": "993905472",
"destinations": [
  { "wallet": "7pBq…QyQ2u", "amountRaw": "596343283", "status": "pending", "payoutSignature": null, "paidAt": null },
  { "wallet": "3Udg…QZgE3c4", "amountRaw": "397562189", "status": "pending", "payoutSignature": null, "paidAt": null }
]
```

Rules, all checked before anything is created:

* exactly one of `recipientWallet` or `destinations`;
* shares sum to `amountRaw`; wallets are distinct; at most 20;
* **SOL:** each destination must receive at least the rent-exempt minimum after fees, because a payout creates the destination account (`MH_017`);
* **SPL:** needs a program version with SPL payout support on the cluster you're calling, otherwise `MH_017`.

## 3. Prepare and broadcast

`/prepare` returns one extra group, `dispersionInitTxs`. It sets up the payout orchestrator, one committed step per destination, and the route's exit binding. Sign each tx with `sourceOwner` and broadcast in order, **after** `routeInitTxs`:

```
keeperFundingTx → routeInitTxs → orchestratorInitTx → sessionInitTxs → dispersionInitTxs
```

`resume.dispersion` shows how much of the binding is already on chain, and resumed calls omit anything that has landed.

## 4. Confirm

Pass the new signatures as `dispersionInitSignatures`:

```json theme={null}
{ "routeInitSignatures": ["…"], "sessionInitSignatures": ["…"], "dispersionInitSignatures": ["…", "…"] }
```

> [!WARNING]
>
> `confirm-broadcast` **refuses to start** a multi-destination transfer until the whole binding is on
> chain, and returns `MH_041` with what's missing. That's deliberate: the route's last hop is a
> decoy, so a route that ran without its binding would leave the funds parked. Broadcast whatever
> `/prepare` still returns, then confirm again.

## 5. Track payouts

After the last hop, the keeper pays each destination and records the payout signature. [`GET /transfers/{id}`](/api-reference/transfers/get) shows each destination's `status` (`pending` → `paid`), `payoutSignature` and `paidAt`.

The transfer stays `active` until **every** destination is paid, then becomes `completed`, and `transfer.completed` fires. For webhooks, `completed` means everyone was paid.


# MultiHopper
Source: https://dev-docs.multihopper.com/index

Programmable multi-hop token routing

## What is MultiHopper?

MultiHopper is a protocol for scheduled, multi-hop token transfers. It enables you to define programmable payment pipelines — specifying who receives tokens, when, and in what sequence — then deploy them on-chain and let the protocol handle execution trustlessly.

> [card] [Get started in minutes](/quickstart)
>
> Create your first route and send your first multi-hop transfer.

## Why MultiHopper?

On-chain payments today are one-shot: sign a transaction, it executes immediately. There is no native way to:

* Schedule a series of transfers across time
* Route tokens through multiple recipients in a defined sequence
* Enforce timing constraints without trusting a centralized scheduler
* Maintain custody guarantees while assets move through a multi-step flow

MultiHopper solves this using on-chain timelocks, a wrapper token architecture, and a permissionless keeper network.

## Explore the protocol

> [card] [How it works](/protocol/how-it-works)
>
> Understand the core mechanism: vaults, wrapper tokens, and hop execution.

> [card] [Architecture](/protocol/architecture)
>
> Smart contracts, application layer, and system components.

> [card] [Route lifecycle](/protocol/route-lifecycle)
>
> From route creation through settlement — step by step.

> [card] [Security model](/concepts/security)
>
> Trust assumptions, threat model, and on-chain enforcement guarantees.

## Use cases

> [card] Vesting schedules
>
> Token unlocks distributed to multiple recipients on a defined timeline.

> [card] Payroll automation
>
> Recurring payments routed through compliance or treasury wallets.

> [card] Escrow flows
>
> Multi-party transactions with time-gated releases.

> [card] Treasury management
>
> Programmatic fund distribution across organizational units.

## Integrate with the API

> [card] [API Reference](/api-reference/introduction)
>
> Create and manage routes programmatically via the MultiHopper REST API.


# Architecture
Source: https://dev-docs.multihopper.com/protocol/architecture

Smart contracts, application layer, and system components

## System Overview

MultiHopper is built as a layered system. The protocol layer enforces all routing guarantees on-chain; the application layer provides the tooling to create and monitor routes.

```
User / Integrator
      ↓
  REST API / App
      ↓
 Keeper Network
      ↓
  Smart Contracts (Anchor / Rust)
      ↓
  Solana + Token2022
```

## Smart Contracts

Two on-chain programs implement the protocol:

> [card] MultiHopper Core
>
> **`3jLoS2wbNgtKzieUUxwg6Xhdv6gbZkHDtPWA9ZAgspFh`**
>
> Handles route creation, hop execution, wrap/unwrap operations, fee collection, provider registration, and fee schedule management. This is the primary program for all route interactions.

> [card] Orchestrator
>
> **`4TPCmR2uN3hDM1FbTsf7ZtFXwXGSz4u1Kxv5YHj6eruX`**
>
> A permissionless execution engine that breaks route deployment into discrete keeper-executable steps. Manages the multi-transaction sequence needed to fund and initialize a route on behalf of the creator.

> [card] Transfer Hook Guard
>
> **`2JEv3pD6nczEvn1xDXaEzehkJofPPjoQQpnW5nGY3r52`**
>
> Implements the Token2022 transfer hook extension for all wrapper mints. Enforces that only the protocol program can move wrapper tokens and that every transfer occurs within a valid, active route context.

### Key On-Chain Accounts

#### MultiHopper Core

| Account | Seed | Description |
| - | - | - |
| `RouteConfig` | `[b"route", route_id_le_bytes]` | Stores the full route definition: hop sequence, recipients, amounts, timing, prepaid hops, provider, and execution state |
| `RouteState` | `[b"state", route_id_le_bytes]` | Mutable execution state for the route — tracks hop progress and finalization |
| `PermanentDelegate` | `[b"delegate", route_id_le_bytes]` | PDA holding permanent delegate authority over the wrapper mint |
| `Vault` (SPL) | `[b"vault_authority", original_mint]` | Program-controlled token account holding original deposited SPL tokens |
| `SolVault` | `[b"sol_vault", token_config_creator]` | Program-controlled lamport vault for SOL routes |
| `WrapperMint` | `[b"mint_authority", route_id_le_bytes]` | Token2022 mint with permanent delegate, metadata pointer, and transfer hook extensions |
| `TokenConfig` | `[b"token_config_global_v2"]` | Global token configuration account |
| `Provider` | `[b"provider", provider_id]` | Integrator registration — stores provider wallet and ID |
| `FeeSchedule` | `[b"fee_schedule", provider_id]` | Tiered fee tiers for a registered provider |

#### Orchestrator

| Account | Seed | Description |
| - | - | - |
| `OrchestratorConfig` | `[b"orchestrator"]` | Stores the full step sequence, keeper share in basis points, step count, and creator |
| `OrchestratorStep` | `[b"step", orchestrator_id, step_index]` | Individual step with type, execute_at timestamp, and execution state |

## Application Layer

| Component | Technology | Purpose |
| - | - | - |
| **Web App** | React 18/19, Vite, TailwindCSS | Route creation UI, wallet connection, transaction signing |
| **API** | Fastify, tRPC (internal), REST `/api/v1` (external) | Transaction building, route management |
| **Scheduler** | Node.js cron | Monitors pending steps and hops, submits keeper transactions |
| **Indexer** | Custom ETL | On-chain event indexing for real-time route status tracking |
| **Database** | PostgreSQL, Drizzle ORM | Route state, user data, execution history |

## Monorepo Structure

The codebase is organized as a Turborepo monorepo:

```
multihopper/
├── apps/
│   ├── web/          # React frontend
│   └── api/          # Fastify API server
├── libs/
│   ├── server/       # tRPC routers and server logic
│   └── shared/       # Shared types and utilities
```

The Anchor programs live in a separate `multihopper-contracts` repository.

## Full Tech Stack

| Layer | Technologies |
| - | - |
| **Smart Contracts** | Anchor, Rust, Token2022 (spl-token-2022) |
| **Frontend** | React 18/19, Vite, TanStack Router, Solana Wallet Adapter |
| **Backend** | Fastify, tRPC, Drizzle ORM, PostgreSQL |
| **Infrastructure** | Turborepo, TypeScript, Docker |

## Architectural Principles

**Distribution and execution are intentionally separated.** The abstraction layer handles asset routing and intermediate wallet coordination. The hop execution engine handles sequenced transfers. This separation allows each layer to evolve independently and makes the security boundary cleaner.

**Permissionless execution.** No single entity controls whether a route executes. Any keeper can trigger orchestrator steps or hop executions — the program validates correctness, not identity.

**Off-chain indexing, on-chain authority.** The indexer and API provide a convenient read layer, but they hold no authority over funds. All state that matters for settlement is on-chain.

**Provider extensibility.** Integrators can register as providers via `register_provider`, attach a `provider_id` to routes, and configure per-provider fee tiers via `initialize_fee_schedule` / `update_fee_schedule`.


# How It Works
Source: https://dev-docs.multihopper.com/protocol/how-it-works

The core mechanism behind MultiHopper's programmable token routing

## Overview

MultiHopper enables scheduled, sequenced token transfers on Solana. The key insight is separating **custody** from **routing**: original tokens stay locked in a program-controlled vault while wrapper tokens flow through the route.

Three on-chain programs implement the protocol:

* **MultiHopper Core** (`3jLoS2wbNgtKzieUUxwg6Xhdv6gbZkHDtPWA9ZAgspFh`) — handles route creation, hop execution, wrap/unwrap operations, provider registration, and fee management.
* **Orchestrator** (`4TPCmR2uN3hDM1FbTsf7ZtFXwXGSz4u1Kxv5YHj6eruX`) — a permissionless execution engine that coordinates the deployment transaction sequence for a route through discrete, keeper-executable steps.
* **Transfer Hook Guard** (`2JEv3pD6nczEvn1xDXaEzehkJofPPjoQQpnW5nGY3r52`) — implements the Token2022 transfer hook extension, enforcing custom compliance rules on every wrapper token movement.

## Core Mechanism: Wrapper Tokens

MultiHopper uses Solana's [Token2022](https://spl.solana.com/token-2022) extensions to create route-specific wrapper tokens.

**1. Deposit into vault**

A user deposits original tokens (SOL or SPL) into an on-chain vault controlled by the protocol program.

**2. Mint wrapper tokens**

The protocol mints an equivalent amount of wrapper tokens using a Token2022 mint with the **permanent delegate** extension enabled. Wrapper tokens are backed 1:1 by the vault.

**3. Execute hops**

The permanent delegate allows the protocol to programmatically transfer wrapper tokens between hop recipients at scheduled times — without requiring recipient signatures at each step.

**4. Redeem**

After the route completes, the final recipient burns their wrapper tokens to redeem the original tokens from the vault.

> [!NOTE]
>
> Original tokens never leave the vault until final redemption. The wrapper token mechanism ensures 1:1 backing throughout the entire route lifecycle.

## Token2022 Extensions Used

MultiHopper relies on three Token2022 extensions to implement its routing logic:

| Extension | Role |
| - | - |
| **Permanent Delegate** | Enables programmatic token transfers without holder signatures — the protocol can move wrapper tokens on behalf of recipients |
| **Metadata Pointer** | Attaches route metadata (hop sequence, timing, recipients) directly to the wrapper mint on-chain |
| **Transfer Hook** | Enforces custom transfer compliance rules at the protocol level on every wrapper token movement |

## Orchestrator: Step-Based Deployment

The **Orchestrator program** coordinates the multi-transaction sequence required to deploy a route. Instead of requiring the user to sign every setup transaction themselves, the orchestrator breaks deployment into discrete **steps** that permissionless keepers can execute.

Each step has a type:

| Step Type | Description |
| - | - |
| `transfer` | Transfer SOL or lamports between accounts (e.g. fund a hop wallet) |
| `wrap_sol` | Wrap SOL into the route's vault via `wrap_sol` on the Core program |
| `wrap_token` | Wrap an SPL token into the route's vault |

When a route is deployed through the orchestrator:

1. An `OrchestratorConfig` account is created with the full step sequence and a `keeper_share_bps` incentive.
2. Individual `OrchestratorStep` accounts are initialized, each with an `execute_at` timestamp.
3. Any keeper can execute each step once its scheduled time arrives — earning a share of the deposited funds.
4. After all steps complete, the orchestrator is closed and rent reclaimed.

## On-Chain Enforcement

Every constraint in a route is enforced by the smart contract — there is no trusted off-chain component with authority over funds.

> [accordion] Timelocks
>
> Each hop and orchestrator step has an `execute_at` timestamp validated against the Solana clock. A hop or step cannot execute before its scheduled time — the transaction will fail at the contract level.

> [accordion] Sequencing
>
> Hops execute in strict order. Hop `N` must complete before hop `N+1` can be triggered. This is enforced by on-chain state tracking within the route account.

> [accordion] Prepaid hop limit
>
> The `prepaid_hops` field on each route enforces how many hops have been fee-paid. The program rejects execution beyond the prepaid limit.

> [accordion] Fee collection
>
> Protocol fees are collected upfront at route creation. Provider integrators can attach a `provider_id` and optional `reference_id` to routes, with per-provider fee schedules managed via the `FeeSchedule` account.

## Token Support

The wrapper mechanism normalizes all Solana token types into a consistent routing interface:

* Native **SOL** (via dedicated `initialize_route_sol` / `wrap_sol` / `unwrap_sol` instructions)
* Standard **SPL tokens**
* **Token2022** tokens

SOL routes use a dedicated `sol_vault` PDA rather than a token account, with `mint_wsol_tickets` used to issue wrapper tokens representing locked SOL.

## What Happens If a Keeper Fails?

If a keeper fails to execute a step or hop at the scheduled time, the step stays pending and any other executor can trigger it. The protocol does not rely on a single keeper — execution is permissionless.

If a step fails on-chain, the `refund_failed_step` instruction on the Orchestrator returns deposited funds to the creator. The `rescue_step` instruction provides an admin escape hatch for stuck steps.

> [card] [Learn about Keepers](/concepts/keepers)
>
> Understand how the keeper network provides permissionless, decentralized execution.


# Route Lifecycle
Source: https://dev-docs.multihopper.com/protocol/route-lifecycle

From route creation through final settlement — step by step

Every MultiHopper route moves through four stages: **Create → Deploy → Execute → Unwrap**.

## Lifecycle Diagram

```
CREATE       User defines route: recipients, amounts, timing, provider
    |
    ▼
DEPLOY       Orchestrator steps fund the route; wrapper tokens minted 1:1
    |
    ▼
EXECUTE      Hops trigger at scheduled times (on-chain timelocks enforced)
    |
    ▼
UNWRAP       Final recipient burns wrapper tokens; original tokens released
```

## Stage 1: Create

The user (or integrator via API) defines the route:

* **Asset** — the token to route (SOL or SPL)
* **Hop sequence** — an ordered list of recipients and timing
* **`hop_amount`** — a single amount shared across all hops
* **`source_owner`** — optional source wallet for abstraction (intermediate funding)
* **`prepaid_hops`** — how many hops have been fee-paid upfront
* **`provider_id`** / **`reference_id`** — optional integrator and external reference IDs

A `RouteConfig` account is created on-chain storing the full definition. The route ID is a 32-byte identifier (`[u8; 32]`).

> [!TIP]
>
> Routes are immutable after creation. Plan your hop sequence carefully before submitting.

## Stage 2: Deploy (Orchestrator)

Route deployment uses the **Orchestrator program** to coordinate the multi-transaction funding sequence. This is handled transparently by the app or API — integrators do not need to manage individual steps.

### How the Orchestrator Works

1. An `OrchestratorConfig` account is created with the full step sequence, `keeper_share_bps` incentive, and step count.
2. Individual `OrchestratorStep` accounts are initialized — each with a type and `execute_at` timestamp:
   * **`transfer`** — transfer SOL/lamports between accounts to fund intermediate wallets
   * **`wrap_sol`** — wrap SOL into the route vault via the Core program
   * **`wrap_token`** — wrap an SPL token into the route vault
3. Keepers execute each step permissionlessly once its scheduled time arrives. Each successful keeper earns a share of deposited funds proportional to `keeper_share_bps`.
4. After all steps complete, the orchestrator is closed and remaining rent is reclaimed.

### Abstraction

When a route is deployed via the abstraction path, intermediate wallets are funded through the orchestrator's `transfer` steps. This allows the source of funds to be separated from the final route configuration — the intermediate wallets facilitate the on-chain setup without directly linking the origin wallet to the final route state.

## Stage 3: Execute

Hops trigger according to the on-chain schedule. For each hop:

1. A keeper submits a `trigger_hop` instruction to the Core program
2. The program validates:
   * Current Solana clock ≥ `execute_at` for this hop
   * Previous hop is complete
   * Hop is within the `prepaid_hops` limit
3. The permanent delegate transfers wrapper tokens from the current recipient to the next
4. The hop is marked complete on-chain

This repeats for every hop in the sequence.

> [!NOTE]
>
> Execution is permissionless — any keeper can submit a valid hop execution. The program enforces all constraints; the keeper cannot deviate from the route definition.

## Stage 4: Unwrap

After the final hop completes, the last recipient can redeem:

1. Submit an `unwrap` (SPL) or `unwrap_sol` (SOL) instruction with their wrapper tokens
2. The program burns the wrapper tokens
3. The equivalent original tokens are released from the vault to the recipient

The route is now **settled**. The `close_route` instruction can be called to reclaim the account rent once the route is fully settled.

## Failure Cases

> [accordion] Hop executed too early
>
> The transaction fails with a clock constraint error. The hop stays pending. Any executor can retry after the scheduled time.

> [accordion] Keeper goes offline
>
> The hop or step stays pending. Any other executor can trigger it. Routes do not expire.

> [accordion] Orchestrator step fails on-chain
>
> The `refund_failed_step` instruction on the Orchestrator returns deposited funds to the creator. The `rescue_step` instruction is available as an admin escape hatch for permanently stuck steps.

> [accordion] Recipient account missing
>
> The executor must ensure recipient token accounts exist before submitting. Standard ATA creation applies.


# Quickstart
Source: https://dev-docs.multihopper.com/quickstart

Send your first multi-hop transfer in minutes

## Prerequisites

* A MultiHopper API key (`mh_test_...` for devnet/testing, `mh_live_...` for production)
* A Solana wallet with funds to transfer (devnet SOL is free)

Create your key from the dashboard of the environment you're building against — keys are
**not** interchangeable between environments. New to MultiHopper? Start on devnet.

> [card] [Get devnet test keys](https://devnet.multihopper.com/developer/dashboard)
>
> Build and test against Solana devnet — issues `mh_test_` keys. Recommended to start here.

> [card] [Get production keys](https://multihopper.com/developer/dashboard)
>
> Go live on mainnet — issues `mh_live_` keys.

> [!NOTE]
>
> Base URLs differ per environment (`https://devnet.multihopper.com` vs `https://multihopper.com`).
> The examples below use relative paths — prefix them with your environment's base URL. See
> [Environments](/concepts/environments) for the full table.

## Transfer flow overview

Creating a transfer takes three API calls, plus an intermediate confirmation step:

```
1. POST /transfers                        → create transfer, receive a quote
2. POST /transfers/:id/prepare            → get serialized transaction bundles
   [sign + broadcast keeperFundingTx FIRST]
   POST /transfers/:id/confirm-broadcast  → record keeperFundingSignature immediately
   [sign + broadcast remaining txs in order]
3. POST /transfers/:id/confirm-broadcast  → submit remaining signatures, trigger deployment
```

Once confirmed, the transfer moves into processing automatically.

## Step 1: Estimate fees (optional)

Check expected costs before creating the transfer.

```bash theme={null}
curl -X POST /api/v1/transfers/estimate \
  -H "x-api-key: mh_test_abc123..." \
  -H "Content-Type: application/json" \
  -d '{
    "tokenMint": "So11111111111111111111111111111111111111112",
    "amountRaw": "1000000000",
    "tokenDecimals": 9,
    "hops": 7
  }'
```

```json theme={null}
{
  "tier": "standard",
  "percentFeeBps": 50,
  "totalFlatFeeLamports": 42000,
  "usdEquivalent": 1502.50
}
```

## Step 2: Create the transfer

```bash theme={null}
curl -X POST /api/v1/transfers \
  -H "x-api-key: mh_test_abc123..." \
  -H "Content-Type: application/json" \
  -d '{
    "tokenMint": "So11111111111111111111111111111111111111112",
    "amountRaw": "1000000000",
    "amountTokens": "1.0",
    "tokenDecimals": 9,
    "tokenSymbol": "SOL",
    "sourceOwner": "<YOUR_WALLET>",
    "recipientWallet": "<RECIPIENT_WALLET>",
    "hops": 7,
    "arrivalSeconds": 300,
    "externalId": "my-order-001"
  }'
```

The response includes the quoted transfer object with a `status` of `awaiting_signature`.

## Step 3: Prepare transactions

Call `prepare` to receive the serialized transaction bundles for this transfer:

```bash theme={null}
curl -X POST /api/v1/transfers/42/prepare \
  -H "x-api-key: mh_test_abc123..."
```

```json theme={null}
{
  "transfer": { "...": "..." },
  "preparedTxs": {
    "routeInitTxs": [{ "base64": "AQAAAA..." }],
    "orchestratorInitTx": "AQAAAA...",
    "sessionInitTxs": ["AQAAAA..."],
    "keeperFundingTx": "AQAAAA...",
    "recentBlockhash": "5eykt4...",
    "lastValidBlockHeight": 291182440
  }
}
```

Sign each transaction in the bundle using your wallet and submit them to Solana. Record the resulting signatures.

## Step 4: Confirm broadcast

Submit the collected signatures to confirm the broadcast:

```bash theme={null}
curl -X POST /api/v1/transfers/42/confirm-broadcast \
  -H "x-api-key: mh_test_abc123..." \
  -H "Content-Type: application/json" \
  -d '{
    "routeInitSignatures": ["4mGxFn7m..."],
    "orchestratorInitSignature": "2qYzLf1x...",
    "sessionInitSignatures": ["7nKpQr3z..."],
    "keeperFundingSignature": "9vLmXt8w..."
  }'
```

The transfer status moves to `processing` and the keeper network takes over deployment.

## Step 5: Monitor status

```bash theme={null}
curl /api/v1/transfers/42 \
  -H "x-api-key: mh_test_abc123..."
```

Or receive real-time updates by [registering a webhook](/api-reference/webhooks).

## Next steps

> [card] [API Reference](/api-reference/introduction)
>
> Full documentation for all endpoints, error codes, and rate limits.

> [card] [Webhooks](/api-reference/webhooks/events)
>
> Receive real-time transfer lifecycle events.

> [card] [How it works](/protocol/how-it-works)
>
> Understand the on-chain abstraction mechanism.

> [card] [Security model](/concepts/security)
>
> Trust assumptions and on-chain guarantees.


