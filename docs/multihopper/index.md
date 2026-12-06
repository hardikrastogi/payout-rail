# MultiHopper

MultiHopper is a protocol for scheduled, multi-hop token transfers. Integrators use a REST API to create and fund routes; on-chain smart contracts handle trustless, keeper-executed delivery. Original tokens are locked in a program-controlled vault while wrapper tokens (Token2022) flow through the route.

## Get started

- [Quickstart](https://dev-docs.multihopper.com/quickstart): Three-call flow to create, prepare, and confirm a transfer
- [API Introduction](https://dev-docs.multihopper.com/api-reference/introduction): Auth, error codes, and rate limits

## API Reference

- [Estimate fees](https://dev-docs.multihopper.com/api-reference/transfers/estimate): Quote fees exactly as the chain will charge them, plus SOL requirements
- [Create transfer](https://dev-docs.multihopper.com/api-reference/transfers/create): Create a quoted transfer to one `recipientWallet` or up to 20 `destinations`, optionally on a custom `route` (POST /transfers)
- [Hop library](https://dev-docs.multihopper.com/api-reference/hop-library): The vetted wallets a custom route can use as hops (GET /hop-library)
- [Route templates](https://dev-docs.multihopper.com/api-reference/route-templates): Save a custom route under a name and reuse it with `routeTemplateId` (/route-templates)
- [Prepare transfer](https://dev-docs.multihopper.com/api-reference/transfers/prepare): Get serialized transaction bundles to sign (POST /transfers/:id/prepare)
- [Confirm broadcast](https://dev-docs.multihopper.com/api-reference/transfers/confirm-broadcast): Submit signatures and trigger on-chain deployment (POST /transfers/:id/confirm-broadcast)
- [Get transfer](https://dev-docs.multihopper.com/api-reference/transfers/get): Poll status, phase, and progress (GET /transfers/:id)
- [List transfers](https://dev-docs.multihopper.com/api-reference/transfers/list): Query transfers by status or date (GET /transfers)
- [Webhooks](https://dev-docs.multihopper.com/api-reference/webhooks/events): Real-time transfer lifecycle events via HMAC-signed POST
- [Usage](https://dev-docs.multihopper.com/api-reference/usage): Fee and volume summary for your integration
- [EVM chains (API)](https://dev-docs.multihopper.com/api-reference/evm): GET /chains, POST /evm/quote, POST /evm/transfers (flow prepared), /prepare, /confirm-broadcast, /recover, GET /evm/transfers, /evm/rewards-wallet — MultiHopper builds every transaction of an EVM settlement route, you sign and broadcast; MH_100–MH_119

## Protocol

- [How it works](https://dev-docs.multihopper.com/protocol/how-it-works): Vault-backed wrapper tokens, orchestrator, keeper execution
- [Architecture](https://dev-docs.multihopper.com/protocol/architecture): Smart contract program IDs, PDA seeds, application stack
- [Route lifecycle](https://dev-docs.multihopper.com/protocol/route-lifecycle): Phases from quote through settlement and recovery

## Concepts

- [Routes](https://dev-docs.multihopper.com/concepts/routes): The core routing primitive — RouteConfig fields, hop structure, constraints
- [Pricing & revenue share](https://dev-docs.multihopper.com/concepts/pricing): On-chain fee schedule, how the tier is chosen, the 50/50 integrator split paid atomically on chain
- [Wrapper tokens](https://dev-docs.multihopper.com/concepts/wrapper-tokens): Token2022 permanent delegate, 1:1 vault backing, transfer hook
- [Orchestrator](https://dev-docs.multihopper.com/concepts/orchestrator): Step-based permissionless deployment engine
- [Keepers](https://dev-docs.multihopper.com/concepts/keepers): Permissionless hop and step execution network
- [Security model](https://dev-docs.multihopper.com/concepts/security): Trust assumptions and on-chain guarantees

## Agentic Integration

- [EVM chains](https://dev-docs.multihopper.com/guides/evm-chains): Same API key on BNB Chain (production) and EVM testnets — three rounds of prepared transactions you sign with your own wallet (no SDK, any language, AI agents via MCP); non-custodial; revenue share paid on chain
- [Multi-destination transfers](https://dev-docs.multihopper.com/guides/multi-destination): Pay up to 20 wallets from one route — shares, dispersionInitTxs, MH_041, per-destination payouts
- [Custom routes](https://dev-docs.multihopper.com/guides/custom-routes): Choose every hop — your own wallets or hop-library bundles, each with its own wait; /estimate as a dry run, MH_018/019/020
- [MCP servers](https://dev-docs.multihopper.com/guides/mcp-server): The API as MCP tools at https://multihopper.com/api/mcp (API key; never signs), and the read-only docs server
- [Agentic integration guide](https://dev-docs.multihopper.com/guides/agentic-integration): Full guide for autonomous agents — transaction signing, broadcast ordering, expiry handling, MCP tool mapping, and a copyable CLAUDE.md context block
