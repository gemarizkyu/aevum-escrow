# AevumEscrow — milestone escrow for freelance work, paid in tUSD8

**Aevum Builder Challenge #1 (DoraHacks) — entry by gemarizkyu**

Freelancers get paid late or not at all; clients pay upfront and get nothing.
AevumEscrow puts the payment in a smart-contract escrow on the
**QDay Aevum testnet**: the client locks tUSD8, the freelancer delivers,
the client approves, and the exact amount is released on-chain. If the work
never comes, the client can cancel for a refund — and after the deadline
anyone can trigger the refund. No middleman, no dispute chat, just the
contract.

- Live demo: contract deployed on Aevum testnet — Escrow `0x0b443DF8E5A741865e310e4b3eFAcdA7c1c71070` ([explorer](https://explorer-test.qday.info/address/0x0b443DF8E5A741865e310e4b3eFAcdA7c1c71070)); web app deployment to Vercel pending (needs a Vercel login)
- Repo: https://github.com/gemarizkyu/aevum-escrow
- Hackathon: https://dorahacks.io/hackathon/qday/detail
- Chain: QDay Aevum testnet, chain ID `44005`, RPC `https://rpc-test.qday.info`
- Token: tUSD8 `0x456569838f1d43009A91ebA4263147Afd7233483` (6 decimals,
  EIP-2612 permit + EIP-3009 signed transfers)

## How it works

```
client                     Escrow (tUSD8)                freelancer
  │  createEscrow(id, freelancer, amount, deadline, desc)
  │ ─────────────────────────────▶│
  │  fund() — approve + fund, OR gasless sign (EIP-3009) + relayer
  │ ─────────────────────────────▶│  state: Created → Funded
  │                               │  (funds locked in the contract)
  │  approveAndRelease()          │
  │ ─────────────────────────────▶│ ── transfer exact amount ──▶ │
  │                               │  state: Funded → Released
  │  cancel()  (before release)  │
  │ ─────────────────────────────▶│ ── refund exact amount ───▶ client
  │                               │  state: Funded → Refunded
  │  claimRefund() after deadline (anyone can call)
  │ ─────────────────────────────▶│ ── refund exact amount ───▶ client
```

- **Exact-amount enforcement:** the contract stores the amount at creation.
  Release and refund always move exactly that amount — a payment for the
  wrong amount can never mark an escrow as released.
- **Unguessable IDs:** escrow IDs are random `bytes32`; sequential IDs could
  be front-run.
- **Gasless funding:** the client signs an EIP-3009 `ReceiveWithAuthorization`
  once (no tQDAY needed) and the relayer submits `fundWithAuthorization`.
  The signed nonce is bound to the escrow ID, so it cannot fund a different
  escrow.
- **State machine:** `Created → Funded → Released | Refunded`,
  `Created → Cancelled` (never funded). Every transition emits an event:
  `EscrowCreated`, `Funded`, `Released`, `Refunded`, `EscrowCancelled`.

## Architecture

```
contracts/            Foundry (Solidity ^0.8.24, EVM Shanghai)
  src/Escrow.sol      the escrow contract (OZ IERC20 + SafeERC20 + ReentrancyGuard)
  src/mocks/MockUSD8.sol  local tUSD8 stand-in (anyone can mint, anvil only)
  test/               45 unit tests (Escrow + Checkout) — all passing
  test/fork/          fork tests vs the real tUSD8 on Aevum (needs RPC access)
  script/DeployEscrow.s.sol
packages/aevum/       chain config, ABIs, EIP-3009 helpers, chunked log reader
web/                  Next.js app (wagmi + RainbowKit)
  /                   setup checker (contract + token + balances)
  /escrow/new         create an escrow
  /escrow/[escrowId]  detail + fund / release / cancel / refund + receipt
  /escrow             recent escrows (from EscrowCreated events) + lookup
  /receipts/[escrowId] on-chain receipt
  /activity           all escrow events (1,000-block chunked reads)
  /api/relay          gasless relayer: fundWithAuthorization only, with
                      amount/client/nonce validation, 1h window, rate limits
examples/             TypeScript scripts from the starter kit (check-setup,
                      pay-gasless, read-payments)
```

The relayer only ever calls `fundWithAuthorization` on the escrow contract,
only for the exact escrow amount, only when the escrow is `Created`, and only
with a signature that recovers to the escrow's client. See
`web/src/app/api/relay/route.ts`.

## Deployment status

### Aevum testnet (44005) — LIVE

Deployed 2 Dec 2026 from the fresh testnet-only deployer wallet
`0xC3D20473AD5F4A0231E736B5DD297948881E5Fd0` (funded by the QDay Discord
faucet: 1 tQDAY + 5 tUSD8). The explorer's verifier is not working yet,
so this README links the exact deployed commit instead (see
[Submitting](#submitting)).

| | |
|---|---|
| Escrow | [`0x0b443DF8E5A741865e310e4b3eFAcdA7c1c71070`](https://explorer-test.qday.info/address/0x0b443DF8E5A741865e310e4b3eFAcdA7c1c71070) |
| tUSD8 | [`0x456569838f1d43009A91ebA4263147Afd7233483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) |
| Deploy tx | [`0x0f6fabfdde572ca28ee5c23a4db6e37333ebeb16dc7935c988a3d9eb83a7891d`](https://explorer-test.qday.info/tx/0x0f6fabfdde572ca28ee5c23a4db6e37333ebeb16dc7935c988a3d9eb83a7891d) (block 4657191, 1,146,909 gas) |
| Deployed commit | `2598c6c` (HEAD at deploy time; see below for the commit that adds this section) |

End-to-end run on the real testnet (2 Dec 2026, 1 tUSD8 escrow,
client = deployer, freelancer = relayer wallet
`0x1044578eC6c1faED11E66FfF0A395996bcb53c0D`), verified on-chain:
`escrowOf` returns state `Released`, freelancer tUSD8 balance 1 tUSD8,
deployer tUSD8 balance 4 tUSD8.

| Flow | Tx hash (testnet) |
|---|---|
| Fund relayer with 0.05 tQDAY (gas for gasless demo) | [`0xdf64ad20022e45288144f7b3d540ba576f21c72cdf27d5e153c568a58055a9ef`](https://explorer-test.qday.info/tx/0xdf64ad20022e45288144f7b3d540ba576f21c72cdf27d5e153c568a58055a9ef) |
| `createEscrow` (id `0x28339d4e…ee4e535`, 1 tUSD8, deadline +7d, "Demo: logo design milestone") | [`0x0282bed146ae319c684f6e6fdc7d7224321c196c4c21046ba68c164e116e54b9`](https://explorer-test.qday.info/tx/0x0282bed146ae319c684f6e6fdc7d7224321c196c4c21046ba68c164e116e54b9) |
| `approve` tUSD8 to Escrow | [`0x4eeac03aa4ef9189f3644a202060ec11f681f1121abadb441f90f409763b043c`](https://explorer-test.qday.info/tx/0x4eeac03aa4ef9189f3644a202060ec11f681f1121abadb441f90f409763b043c) |
| `fund` | [`0xded9319b47690df1a915e613252af15ca2264d1f7ca57df61f5f3812182026ec`](https://explorer-test.qday.info/tx/0xded9319b47690df1a915e613252af15ca2264d1f7ca57df61f5f3812182026ec) |
| `approveAndRelease` (block 4653409, status success, 2 logs) | [`0xb215764559284115e09d68ba6ba57c5a5501347826cae908cc964bd691820af8`](https://explorer-test.qday.info/tx/0xb215764559284115e09d68ba6ba57c5a5501347826cae908cc964bd691820af8) |

Balances after the run: deployer 0.948480022 tQDAY + 4 tUSD8; relayer
0.05 tQDAY + 1 tUSD8. Fork tests against the real tUSD8 also pass
(`make test-fork`: 6/6, `AevumForkTest` 3/3 + `EscrowForkTest` 3/3).

### Local demo (anvil, chain 31337) — VERIFIED

Deterministic local deployment (`make anvil` → `make deploy-escrow-local`):

| | |
|---|---|
| Escrow | `0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0` |
| MockUSD8 (tUSD8 stand-in) | `0x5FbDB2315678afecb367f032d93F642f64180aa3` |

End-to-end run against anvil (10 tUSD8, 6 decimals), all via the real
contract + the real relayer API:

| Flow | Tx hash (anvil) |
|---|---|
| create → fund (approve+fund) → release, freelancer paid exact amount | fund `0xc17d83c6158a35ecd155ce7094282f4f4e3f1fef564dac289b419cb13acb2f2e`, release `0xeb4f74f7e620caf40f306034f5a2272a4e6edfd057f75f8a56010ee723c1ff52` |
| create → fund → cancel, client refunded exact amount | `0xdff0ee38e226bed83bff9bb72f36f14e3fed788be462aa1ffaedafaca1ffc476` |
| gasless fund (EIP-3009 sign → `POST /api/relay`) | `0xf27f70d555d3f2f9a4f953a4f138df2523a16c04cac6cf2d96c8cc4aafaafaaa` |
| create → fund → warp past deadline → `claimRefund` by a stranger | `0x0be16b5d6186de5b6487ccb7a5310c036bac810ceeab6f9b16675f4bf91f9e90` |
| `cancelUnfunded` | `0x79dd29742bab86d76361f4ea98c6f4dd3029e4f28c7a038039069593d0a8c889` |

## Reproduce it

```bash
git clone https://github.com/gemarizkyu/aevum-escrow.git
cd aevum-escrow
make install          # Solidity libs + JS packages
make check            # build, Shanghai opcode check, unit tests, fork tests, typecheck
make anvil            # terminal 1: empty local chain (Shanghai rules)
make deploy-escrow-local   # terminal 2: MockUSD8 + Escrow on anvil
cp web/.env.example web/.env.local
#   NEXT_PUBLIC_NETWORKS=local
#   NEXT_PUBLIC_ESCROW_LOCAL=<address from deploy-escrow-local>
#   RELAYER_PRIVATE_KEY=<an anvil test key — local only, enables gasless>
make dev              # http://localhost:3000 (webpack; Turbopack dev is broken
                      # in this Next.js version for next/font/google)
```

Get MockUSD8 on anvil (anyone can mint the mock): `cast send <MockUSD8>
"mint(address,uint256)" <your address> <amount e6> --rpc-url
http://127.0.0.1:8545 --unlocked --from 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`.

Against the real testnet instead of anvil: fund a fresh test wallet from the
QDay Discord faucet (`/faucet <address>`, 1 tQDAY + 5 tUSD8) or the web
faucet at https://faucet.qday.info, deploy with
`make deploy-escrow-aevum`, and set `NEXT_PUBLIC_NETWORKS=aevum` +
`NEXT_PUBLIC_ESCROW_AEVUM`.

## Submitting

For the DoraHacks submission page:

- Public repo: https://github.com/gemarizkyu/aevum-escrow
- Contract addresses on Aevum testnet (44005) + explorer links: Escrow
  `0x0b443DF8E5A741865e310e4b3eFAcdA7c1c71070`
  (https://explorer-test.qday.info/address/0x0b443DF8E5A741865e310e4b3eFAcdA7c1c71070),
  deployed in commit `2598c6c`; this README update is the commit right
  after it.
- Demo transaction hashes: the testnet end-to-end run above (create, fund,
  release — all verified on-chain), plus the local anvil run below.
- Live deployment: _TBD — Vercel deploy needs a Vercel login (see below)_.

Deploy the web app to Vercel: import the repo, set **Root Directory** to
`web`, set `NEXT_PUBLIC_NETWORKS=aevum`,
`NEXT_PUBLIC_ESCROW_AEVUM=<deployed address>`,
`TRUSTED_IP_HEADER=x-vercel-forwarded-for`, and (for gasless funding)
`RELAYER_PRIVATE_KEY=<fresh test wallet with a little tQDAY>` in Project
Settings → Environment Variables, then redeploy. Keep the whole repo
connected (not just `web/`): the app imports `packages/aevum` through the
pnpm workspace.

## Differences from Ethereum (Aevum testnet)

- **Shanghai EVM** — no Cancun opcodes. `evm_version = "shanghai"` in
  `contracts/foundry.toml`; `make build` checks the bytecode.
- **1,000-block log limit** — `eth_getLogs` over a bigger range fails; the
  app uses `getLogsChunked` from `@aevum-kit/aevum`.
- **Explorer verification** — not working yet; addresses + exact commit are
  in this README instead.
- **No WebSocket RPC** — polling over HTTPS only.
- **Legacy transactions** — type 0, the same as QDay's own faucet.

## Credit & license

Based on **Aevum Starter Kit (MIT, © 2026 PQA Labs)** —
https://github.com/qday-io/aevum-starter-kit. The kit's `LICENSE` and
`NOTICE.md` are kept as-is; the escrow contract, tests and web app in this
repo are original work for the challenge. This repo is MIT licensed.
