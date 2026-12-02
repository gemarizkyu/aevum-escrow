import type { Metadata } from "next";
import { links, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import { GitHubIcon } from "@/components/Icons";
import { repoUrl } from "@/lib/env";

export const metadata: Metadata = { title: "Docs" };

const HACKATHON_URL = "https://dorahacks.io/hackathon/qday/detail";
const DISCORD_URL = "https://discord.gg/bYPhjmrSfK";

const sections = [
  { id: "challenge", label: "The challenge" },
  { id: "what", label: "What AevumEscrow is" },
  { id: "quickstart", label: "Quickstart" },
  { id: "network", label: "Network details" },
  { id: "tokens", label: "Get test tokens" },
  { id: "deploy", label: "Deploy to Aevum" },
  { id: "escrow", label: "How the escrow works" },
  { id: "differences", label: "Differences from Ethereum" },
  { id: "commands", label: "Commands" },
  { id: "submitting", label: "Submitting your project" },
  { id: "judging", label: "Judging" },
  { id: "faq", label: "FAQ" },
];

function Code({ children }: { children: string }) {
  return (
    <pre className="code">
      <code>{children.trim()}</code>
    </pre>
  );
}

export default function DocsPage() {
  return (
    <main className="shell">
      <div className="page-head">
        <div>
          <p className="eyebrow">Docs</p>
          <h1>AevumEscrow — milestone escrow for freelance work</h1>
          <p className="lede">
            Everything in this app, on one page: run it locally, deploy Escrow to chain 44005, and the few places where Aevum behaves
            differently from Ethereum.
          </p>
        </div>
        <a className="btn secondary" href={repoUrl} target="_blank" rel="noreferrer">
          <GitHubIcon />
          View the code on GitHub
        </a>
      </div>

      <div className="notice warn">
        <strong>Judging counts activity on Aevum.</strong>
        <span>Contracts, escrows and transfers must happen on Aevum testnet. Settling only on another chain (for example x402 on Base) doesn&apos;t count.</span>
      </div>

      <div className="docs">
        <nav className="docs-toc" aria-label="On this page">
          <p className="docs-toc-title">On this page</p>
          {sections.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              {s.label}
            </a>
          ))}
        </nav>

        <article className="docs-body">
          <section id="challenge">
            <h2>Aevum Builder Challenge #1</h2>
            <p>
              Build a payment app with the <strong>tUSD8</strong> stablecoin on Aevum testnet. Fully online, solo or teams of 2 to 4. Your
              project is built during the build window, and every contract runs on Aevum testnet with test tokens only. Open-source
              boilerplate, templates and this kit are allowed when their license permits it. See{" "}
              <a href="#licenses">Licenses and credit</a>.
            </p>
            <div className="table-wrap">
              <table className="data docs-table">
                <tbody>
                  <tr><th scope="row">Kickoff</th><td>16 Nov 2026, 14:00 HKT (06:00 UTC)</td></tr>
                  <tr><th scope="row">Submission deadline</th><td>11 Dec 2026, 16:00 HKT (08:00 UTC). Late submissions aren&apos;t accepted.</td></tr>
                  <tr><th scope="row">Judging</th><td>12 to 14 Dec 2026</td></tr>
                  <tr><th scope="row">Winners</th><td>15 Dec 2026, 14:00 HKT (06:00 UTC)</td></tr>
                  <tr><th scope="row">Prizes</th><td>$1,500 in USDT: 1st $800, 2nd $500, 3rd $200</td></tr>
                  <tr><th scope="row">Help</th><td><a href={DISCORD_URL} target="_blank" rel="noreferrer">QDay Discord</a>, Monday to Friday, 10:00 to 18:00 HKT</td></tr>
                  <tr><th scope="row">Submit at</th><td><a href={HACKATHON_URL} target="_blank" rel="noreferrer">dorahacks.io/hackathon/qday</a></td></tr>
                </tbody>
              </table>
            </div>
            <p>
              Full rules: <a href={HACKATHON_URL} target="_blank" rel="noreferrer">the DoraHacks challenge page</a>. They win over anything on
              this page.
            </p>
          </section>

          <section id="what">
            <h2>What AevumEscrow is</h2>
            <p>
              A milestone escrow for freelance work, paid in <strong>tUSD8</strong>. A client creates an escrow for a freelancer — amount,
              deadline and a short description — funds it, and then either releases the exact amount to the freelancer when the work is done,
              or cancels for a refund. After the deadline, anyone can trigger the refund if the work never landed.
            </p>
            <p>The lifecycle, in one line each:</p>
            <ul>
              <li><strong>Created</strong> — the escrow exists, no funds have moved. The client can fund it or void it.</li>
              <li><strong>Funded</strong> — the tUSD8 is locked in the contract. The client can release it or cancel for a refund.</li>
              <li><strong>Released</strong> — the freelancer got exactly the escrowed amount. Finished.</li>
              <li><strong>Refunded</strong> — the client got the money back, by cancelling or by a deadline refund claim.</li>
              <li><strong>Cancelled</strong> — voided before funding. No funds ever moved.</li>
            </ul>
            <p>
              Funding is either standard (<code>approve</code> + <code>fund</code>, two transactions, you pay gas) or gasless: the client
              signs an EIP-3009 authorization once and a relayer submits <code>fundWithAuthorization</code>, so the client needs no tQDAY.
            </p>
          </section>

          <section id="quickstart">
            <h2>Quickstart</h2>
            <p>
              Five minutes, no funds needed. You need Node 22+, pnpm and Foundry (<code>foundryup</code>).
            </p>
            <Code>{`
git clone --recursive ${repoUrl}.git
cd aevum-escrow
make install          # Solidity libs + JS packages
make check            # build, Shanghai opcode check, unit tests, fork tests
`}</Code>
            <p>Run the whole app against a local copy of Aevum, with the real tUSD8 and free test balances:</p>
            <Code>{`
# terminal 1: local copy of Aevum testnet on 127.0.0.1:8555 (chain 440050)
make fork

# terminal 2: deploy Escrow and give yourself test money
make deploy-escrow-fork              # prints the Escrow address
make deal TO=<your wallet address>   # 100 tUSD8 + 10 tQDAY, on the fork only

cp web/.env.example web/.env.local
#   NEXT_PUBLIC_NETWORKS=fork,aevum
#   NEXT_PUBLIC_ESCROW_FORK=<address from deploy-escrow-fork>
#   RELAYER_PRIVATE_KEY=<an anvil test key>   (optional: enables gasless mode)
make dev
`}</Code>
            <p>
              Use the <strong>Local fork / Aevum testnet</strong> switcher in the header. The first time you pick the fork, your wallet offers to
              add &quot;Aevum fork (local)&quot; as a new network. After that, switching is one click, and your real testnet network stays
              untouched.
            </p>
            <div className="card info">
              <h3>Why the fork has its own chain ID (440050)</h3>
              <p className="sub">
                It copies Aevum&apos;s state (accounts, balances, tUSD8), but anything you sign there, such as an EIP-3009 authorization or a
                permit, can&apos;t be replayed on the real testnet, and wallets never mix the two up. <code>make deploy-escrow-fork</code> also deploys
                from a random address nobody has the key to, so its contract addresses can&apos;t be claimed on the real testnet.
              </p>
            </div>
            <p>
              Any of anvil&apos;s default accounts works as a local relayer. Those keys are public, so the relayer refuses them on Aevum testnet: give it a fresh test wallet there. Want an empty
              chain instead? <code>make anvil</code> + <code>make deploy-escrow-local</code> deploys a <code>MockUSD8</code> that anyone can mint with{" "}
              <code>make mint</code>.
            </p>
          </section>

          <section id="network">
            <h2>Network details</h2>
            <div className="table-wrap">
              <table className="data docs-table">
                <tbody>
                  <tr><th scope="row">Network</th><td>QDay Aevum Testnet</td></tr>
                  <tr><th scope="row">Chain ID</th><td><code>44005</code></td></tr>
                  <tr><th scope="row">RPC</th><td><code>https://rpc-test.qday.info</code> (HTTPS only, no WebSocket)</td></tr>
                  <tr><th scope="row">Explorer</th><td><a href={links.explorer} target="_blank" rel="noreferrer">{links.explorer.replace("https://", "")}</a></td></tr>
                  <tr><th scope="row">Gas token</th><td>tQDAY (18 decimals), about 1 gwei. 1 tQDAY covers hundreds of contract calls.</td></tr>
                  <tr><th scope="row">EVM version</th><td><strong>Shanghai</strong></td></tr>
                  <tr><th scope="row">tUSD8</th><td><code className="wrap">{TUSD8_ADDRESS}</code><br />6 decimals, USDC-style: EIP-2612 <code>permit</code>, EIP-3009 signed transfers. EIP-712 domain <code>name: &quot;tUSD8&quot;</code>, <code>version: &quot;2&quot;</code>.</td></tr>
                  <tr><th scope="row">Multicall3</th><td><code className="wrap">0xcA11bde05977b3631167028862bE2a173976CA11</code></td></tr>
                </tbody>
              </table>
            </div>
            <p>
              All of this is exported from <code>@aevum-kit/aevum</code> (<code>packages/aevum/src/chain.ts</code> and <code>contracts.ts</code>).
            </p>
          </section>

          <section id="tokens">
            <h2>Get test tokens</h2>
            <ul>
              <li>
                <strong>Discord faucet (for challenge participants, recommended):</strong> enough to deploy and pay, and no mainnet balance
                needed. See below.
              </li>
              <li>
                <strong>Web faucet:</strong>{" "}
                <a href={links.faucetWeb} target="_blank" rel="noreferrer">faucet.qday.info</a>. Check the page for its rules.
              </li>
              <li>
                <strong>Local fork:</strong> <code>make deal TO=&lt;address&gt;</code> for unlimited test balances. Nothing leaves your machine.
              </li>
            </ul>
            <p>1 tQDAY is plenty: deploying <code>Escrow</code> costs well under 0.01 tQDAY.</p>
            <h3>Discord faucet</h3>
            <ol>
              <li>
                Join the <a href={DISCORD_URL} target="_blank" rel="noreferrer">QDay Discord</a>.
              </li>
              <li>
                In <code>#verify</code>, react with ✅ to get the <strong>Verified</strong> role.
              </li>
              <li>
                Type <code>/faucet</code>, paste your wallet address, and send. The bot answers privately (only you see it) with the
                transaction links.
              </li>
            </ol>
            <ul>
              <li>You get <strong>1 tQDAY + 5 tUSD8</strong>, usually within a few seconds.</li>
              <li>
                <strong>Once per Discord account and once per address.</strong> Use the address you&apos;ll build with. Running out? Ask in
                the help channel.
              </li>
              <li>It works for Discord accounts that aren&apos;t brand new. If you can&apos;t claim, the bot says why.</li>
              <li>Unlike the web faucet, it doesn&apos;t check for an Ethereum mainnet balance, so a fresh testnet-only wallet works.</li>
            </ul>
          </section>

          <section id="deploy">
            <h2>Deploy to Aevum testnet</h2>
            <p>Keep your deployer key out of files and shell history. Foundry&apos;s encrypted keystore asks for the key once and a password each time:</p>
            <Code>{`
cast wallet import aevum-deployer --interactive   # paste the key of a TEST wallet
cast wallet address --account aevum-deployer      # fund this address from the faucet

make deploy-escrow-aevum ACCOUNT=aevum-deployer  # deploys Escrow against the real tUSD8
`}</Code>
            <p>
              Then set <code>NEXT_PUBLIC_ESCROW_AEVUM</code> in <code>web/.env.local</code> and add <code>aevum</code> to{" "}
              <code>NEXT_PUBLIC_NETWORKS</code>.
            </p>
            <p>
              <strong>Putting the app online:</strong> set <code>NEXT_PUBLIC_NETWORKS=aevum</code> only. With <code>fork</code> or{" "}
              <code>local</code> listed, visitors get a &quot;Local fork&quot; option that points at their own 127.0.0.1. Give the relayer its own
              wallet with a little tQDAY, and read the relayer notes in <a href="#escrow">How the escrow works</a>.
            </p>
            <div className="notice bad">
              <strong>Use a wallet made only for testing.</strong>
              <span>Never paste a private key into chat, an issue, or a committed file.</span>
            </div>
            <p>
              <strong>Contract verification</strong> on the explorer isn&apos;t working yet, so <code>forge verify-contract</code> fails for now.
              Put your contract addresses and a link to the exact commit in your README and submission instead.
            </p>
          </section>

          <section id="escrow">
            <h2>How the escrow works</h2>
            <p>
              <code>Escrow</code> takes one token (tUSD8, or MockUSD8 locally) in its constructor. Each <code>escrowId</code> (any{" "}
              <code>bytes32</code>, generated randomly by the app) is one job: a client, a freelancer, an amount, a deadline and a
              description. The money is locked in the contract while funded, and exactly the escrowed amount moves on release or refund — no
              fees, no partial payouts.
            </p>
            <div className="grid-2">
              <div className="card">
                <h3>Standard funding</h3>
                <p className="sub">Two transactions. The client pays gas.</p>
                <Code>{`
client → approve(Escrow, amount) → tUSD8
client → fund(escrowId)          → Escrow
         Escrow pulls the tokens with transferFrom
`}</Code>
              </div>
              <div className="card">
                <h3>Gasless funding</h3>
                <p className="sub">One signature. The client needs no tQDAY.</p>
                <Code>{`
client  signs ReceiveWithAuthorization (off-chain)
relayer → fundWithAuthorization(...) → Escrow
          Escrow → receiveWithAuthorization
          tUSD8 → Escrow (locked until release/refund)
`}</Code>
              </div>
            </div>
            <p>Design choices worth keeping:</p>
            <ul>
              <li>
                The signed <code>nonce</code> must equal <code>Escrow.authorizationNonce(escrowId)</code> —{" "}
                <code>keccak256(abi.encode(address(this), escrowId))</code>. That binds the signature to one escrow, so a relayer can&apos;t
                reuse it to fund a different escrow. The relayer also recovers the signer from the signature and checks it is the escrow&apos;s
                client before sending anything.
              </li>
              <li>
                <code>receiveWithAuthorization</code> (not <code>transferWithAuthorization</code>) means only the Escrow can pull the funds, so
                nobody can front-run the signature into a plain transfer.
              </li>
              <li>
                Only the client can release or cancel. After the deadline, <code>claimRefund</code> is open to anyone — that&apos;s deliberate,
                so a stuck escrow doesn&apos;t need the client to come back.
              </li>
              <li>
                Every state change emits an event (<code>EscrowCreated</code>, <code>Funded</code>, <code>Released</code>,{" "}
                <code>Refunded</code>, <code>EscrowCancelled</code>). The receipt and activity pages read only those events and{" "}
                <code>escrowOf</code> — nothing else is trusted.
              </li>
            </ul>
            <p>
              The relayer (<code>web/src/app/api/relay/route.ts</code>) pays gas for anyone who calls it, so it has rails. Keep them:
            </p>
            <ul>
              <li>Only <code>fundWithAuthorization</code> on your Escrow, nothing else.</li>
              <li>Only the escrow&apos;s exact amount, only from its client, only with that escrow&apos;s nonce.</li>
              <li>Skips escrows that aren&apos;t Created or are already being submitted, and simulates before sending.</li>
              <li>Refuses anvil&apos;s public keys on a real network, caps the signature window at 1 hour, rate-limits per IP and per client, and stops at a daily cap.</li>
              <li>
                <strong>The limits live in memory.</strong> Fine for <code>next start</code> on one server; on serverless hosts move them to a shared
                store (Redis, your database). Set <code>TRUSTED_IP_HEADER</code> to your host&apos;s client-IP header.
              </li>
            </ul>
            <div className="notice warn">
              <strong>Anyone can create an escrow naming any freelancer.</strong>
              <span>
                Creating is free and permissionless; only funding moves money, and only the client&apos;s own tokens. Never treat an unfunded
                escrow as a promise of payment — check <code>escrowOf</code> and its state before you start work.
              </span>
            </div>
            <p>Code to read, in order:</p>
            <ol>
              <li><code>contracts/src/Escrow.sol</code></li>
              <li><code>contracts/test/Escrow.t.sol</code>: every rule above as a test</li>
              <li><code>web/src/app/escrow/new/page.tsx</code>: the create form</li>
              <li><code>web/src/app/escrow/[escrowId]/page.tsx</code>: fund, release, cancel and claim-refund in the UI</li>
              <li><code>web/src/app/api/relay/route.ts</code>: the gasless relayer</li>
            </ol>
          </section>

          <section id="differences">
            <h2>Differences from Ethereum</h2>
            <div className="table-wrap">
              <table className="data docs-table wide">
                <thead>
                  <tr><th>Topic</th><th>What happens</th><th>What to do</th></tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>Shanghai EVM</strong></td>
                    <td>Cancun opcodes (<code>MCOPY</code>, <code>TSTORE</code>/<code>TLOAD</code>, blob ops) don&apos;t exist. Cancun bytecode deploys, then reverts with <code>invalid opcode</code>.</td>
                    <td>Keep <code>evm_version = &quot;shanghai&quot;</code>. <code>make build</code> runs <code>tools/check-shanghai.mjs</code>. Avoid OpenZeppelin&apos;s <code>*Transient</code> contracts.</td>
                  </tr>
                  <tr>
                    <td><strong>anvil hides it</strong></td>
                    <td>Plain <code>anvil --fork-url</code> runs Cancun, so bad bytecode passes local tests.</td>
                    <td>Always add <code>--hardfork shanghai</code> (the Makefile does).</td>
                  </tr>
                  <tr>
                    <td><strong>1,000-block log limit</strong></td>
                    <td><code>eth_getLogs</code> over more than 1,000 blocks fails.</td>
                    <td>Use <code>getLogsChunked</code> from <code>@aevum-kit/aevum</code>, starting from your deploy block.</td>
                  </tr>
                  <tr>
                    <td><strong>No WebSocket RPC</strong></td>
                    <td><code>watchContractEvent</code> over WS won&apos;t connect.</td>
                    <td>Poll over HTTPS (viem&apos;s default for <code>http()</code>).</td>
                  </tr>
                  <tr>
                    <td><strong>Explorer verification</strong></td>
                    <td>Not working yet.</td>
                    <td>Share addresses and the exact commit instead.</td>
                  </tr>
                  <tr>
                    <td><strong>Legacy transactions</strong></td>
                    <td>The kit&apos;s scripts and relayer send legacy (type 0) transactions, like QDay&apos;s own faucet.</td>
                    <td><code>--legacy</code> in <code>forge script</code>, <code>type: &quot;legacy&quot;</code> in viem.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section id="commands">
            <h2>Commands</h2>
            <Code>{`
make install        Fetch Solidity libs and JS packages
make build          Compile contracts and check they are Shanghai-safe
make test           Unit tests (local, no network)
make test-fork      Tests against the real tUSD8 on a local fork of Aevum
make check          Everything CI runs
make anvil          Empty local chain (31337) with Aevum's EVM rules
make fork           Local copy of Aevum testnet on 127.0.0.1:8555 (chain 440050)
make deploy-escrow-local   Deploy MockUSD8 + Escrow to \`make anvil\`
make deploy-escrow-fork    Deploy Escrow (real tUSD8) to \`make fork\`
make deploy-escrow-aevum   Deploy Escrow to Aevum testnet (ACCOUNT=<keystore>)
make mint           \`make anvil\` only: mint MockUSD8 (TO=, CHECKOUT=, AMOUNT=)
make deal           \`make fork\` only: give TO tUSD8 and tQDAY
make dev            Start the web app
`}</Code>
          </section>

          <section id="submitting">
            <h2>Submitting your project</h2>
            <p>What the challenge asks for:</p>
            <ul>
              <li><strong>Open-source code:</strong> a public GitHub repository with clean, readable code.</li>
              <li><strong>Aevum integration:</strong> evidence that your app runs on QDay infrastructure, for example your contracts or QDay dapps.</li>
              <li><strong>Live deployment:</strong> a working demo, a prototype interface, or a Docker image that runs the app.</li>
              <li><strong>Documentation:</strong> the problem you solve, your architecture, the core workflows, and the technologies you used.</li>
              <li><strong>Demo:</strong> the top 5 projects present a 3 to 5 minute live walkthrough on a video call.</li>
            </ul>
            <p>Make it easy for judges to check your on-chain activity:</p>
            <ul>
              <li>Contract addresses on Aevum testnet (<code>44005</code>), with explorer links.</li>
              <li>A link to the exact commit you deployed.</li>
              <li>A few transaction hashes that show your app working. The receipt and activity pages show them.</li>
            </ul>
            <h3>Before you submit</h3>
            <ul className="checklist">
              <li>Submitted before the deadline. Submit early; the portal gets slow at the end.</li>
              <li>The repo is public and opens in a logged-out browser.</li>
              <li>No private keys, <code>.env</code> files or API keys in the repo or its commit history.</li>
              <li>A stranger can run the project from your README.</li>
              <li>Contracts and escrows are on Aevum testnet, not another network.</li>
              <li>The demo link works without logging in.</li>
              <li>Every team member is listed and registered.</li>
              <li>The repo has an open-source license, and every template or snippet you reused is credited.</li>
            </ul>
            <h3 id="licenses">Licenses and credit</h3>
            <p>
              The organizers confirmed that boilerplate, scaffolding and templates are allowed, as long as their license permits the use.
              This app is built on the Aevum Starter Kit, MIT licensed.
            </p>
            <ul>
              <li>Put a permissive open-source license on your repo, usually MIT or Apache 2.0.</li>
              <li>
                If you start from the kit, keep its <code>LICENSE</code> file (or its copyright notice) and say so in your README, for example:
                &quot;Based on Aevum Starter Kit (MIT, PQA Labs)&quot;.
              </li>
              <li>Keep the original copyright and license headers in any file you copy from another project.</li>
              <li>Put a short comment above any code snippet you borrow, naming the source repo, author and license.</li>
              <li>
                List your third-party dependencies and their licenses in your README or a <code>NOTICE</code> file. This kit&apos;s{" "}
                <a href={`${repoUrl}/blob/main/NOTICE.md`} target="_blank" rel="noreferrer">NOTICE.md</a> shows one way to do it.
              </li>
              <li>If you copy a whole directory or library, keep its original <code>LICENSE</code> file in that folder.</li>
            </ul>
          </section>

          <section id="judging">
            <h2>Judging</h2>
            <p>What judges look at. The DoraHacks page has the current list and weights.</p>
            <div className="table-wrap">
              <table className="data docs-table wide">
                <thead>
                  <tr><th>Criterion</th><th>What it means</th></tr>
                </thead>
                <tbody>
                  <tr><td><strong>Innovation</strong></td><td>A new idea, architecture or business model that goes beyond templates (this kit included). Creative use of agents and agentic payments.</td></tr>
                  <tr><td><strong>Technical quality</strong></td><td>Deep, correct platform use (smart accounts, scoped sessions, budgets, expiry). Tested code that handles retries, idempotency and async failures.</td></tr>
                  <tr><td><strong>Real-world utility</strong></td><td>A real problem for a clear audience that would pay. A believable path to merchants, agents and mainnet.</td></tr>
                  <tr><td><strong>User experience</strong></td><td>Fast onboarding, clear status and error messages, works across devices. A pitch that explains the problem.</td></tr>
                  <tr><td><strong>Demo</strong></td><td>A reliable testnet demo with live on-chain activity, showing the main flow and how failures are handled.</td></tr>
                  <tr><td><strong>Documentation</strong></td><td>Setup steps, an architecture diagram, API references, integrations, assumptions, limitations and a roadmap.</td></tr>
                  <tr><td><strong>Safety and controls</strong></td><td>Least-privilege sessions, budget caps, safe key storage, injection protection, audit trails, verifiable receipts, easy revoke.</td></tr>
                </tbody>
              </table>
            </div>
          </section>

          <section id="faq">
            <h2>FAQ</h2>
            <dl className="faq">
              <dt>Do I have to use the escrow as-is?</dt>
              <dd>No. It&apos;s an example. Keep the parts you need (<code>packages/aevum</code>, the chunked log reader, the setup checker) and replace the rest.</dd>
              <dt>Can I use account abstraction?</dt>
              <dd>It isn&apos;t required for this challenge, and there&apos;s no officially supported bundler or paymaster. A normal wallet plus tUSD8 payments is enough. To spare users gas, use the gasless funding in this app (EIP-3009 with a relayer). For budgets, limits, expiry and revoke, write them into your own contract. You can deploy your own ERC-4337 setup if you want to, but the team won&apos;t support or debug it.</dd>
              <dt>Can I use Hardhat?</dt>
              <dd>Yes. Set <code>evmVersion: &quot;shanghai&quot;</code> in the Solidity settings, and <code>hardfork: &quot;shanghai&quot;</code> for the Hardhat network.</dd>
              <dt>My transaction fails with invalid opcode.</dt>
              <dd>You compiled for Cancun. See <a href="#differences">Differences from Ethereum</a>.</dd>
              <dt>eth_getLogs errors on a big range.</dt>
              <dd>Split it into 1,000-block chunks with <code>getLogsChunked</code>.</dd>
              <dt>Can I deploy to Sepolia or another testnet?</dt>
              <dd>Not for the challenge. Contracts and escrows must be on Aevum testnet (<code>44005</code>).</dd>
              <dt>Can I pay gas in tUSD8?</dt>
              <dd>Not out of the box: there&apos;s no public paymaster that takes tUSD8 yet. Gasless funding (a relayer pays the tQDAY) is the way to spare users gas today.</dd>
              <dt>Which explorer?</dt>
              <dd><a href={links.explorer} target="_blank" rel="noreferrer">{links.explorer.replace("https://", "")}</a>. explorer.qday.io is mainnet.</dd>
              <dt>Where do I ask for help?</dt>
              <dd>
                In the <a href={DISCORD_URL} target="_blank" rel="noreferrer">QDay Discord</a>&apos;s Builder Challenge channels (verify first
                to see them). The team answers Monday to Friday, 10:00 to 18:00 HKT (02:00 to 10:00 UTC).
              </dd>
              <dt>The web faucet says &quot;address not eligible&quot;.</dt>
              <dd>The web faucet only pays addresses that hold a little ETH, USDT or USDC on Ethereum mainnet. Use the Discord faucet instead.</dd>
            </dl>
          </section>

          <p className="fine">
            Source and full README: <a href={repoUrl} target="_blank" rel="noreferrer">{repoUrl.replace("https://", "")}</a>. QDay&apos;s general
            guide: <a href={links.docs} target="_blank" rel="noreferrer">{links.docs.replace("https://", "")}</a>. MIT licensed, © 2026 PQA
            Labs.
          </p>
        </article>
      </div>
    </main>
  );
}
