"use client";

import { addressUrl, authorizationWindow, erc20Abi, escrowAbi, escrowTypedData, getLogsChunked, txUrl } from "@aevum-kit/aevum";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { formatUnits, getAbiItem, isHash, isHex, type AbiEvent, type Hash, type Hex, type PublicClient } from "viem";
import { useAccount, useConfig, usePublicClient, useReadContract } from "wagmi";
import { readContract, signTypedData, simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { CheckIcon } from "@/components/Icons";
import { useToken } from "@/components/useToken";
import { useNetwork } from "@/lib/network";
import { explain } from "@/lib/errors";
import { deadlineIn, escrowLabel, escrowStateLabel, formatDeadline, short } from "@/lib/escrow";
import { networkByChainId } from "@/lib/env";

type Mode = "gasless" | "standard";
type Phase = "idle" | "working" | "done" | "error";

const ZERO = "0x0000000000000000000000000000000000000000";

const FUND_STEPS: Record<Mode, { title: string; who: string }[]> = {
  gasless: [
    { title: "Sign funding authorization", who: "EIP-3009 · your wallet signs, no gas" },
    { title: "Relayer submits transaction", who: "fundWithAuthorization · the relayer pays gas" },
    { title: "Confirmed on chain", who: "The Funded event is the proof" },
  ],
  standard: [
    { title: "Approve tUSD8", who: "approve(Escrow, exact amount) · you pay gas" },
    { title: "Fund escrow", who: "Escrow.fund(escrowId) · you pay gas" },
    { title: "Confirmed on chain", who: "The Funded event is the proof" },
  ],
};

interface HistoryEvent {
  kind: string;
  party: string;
  amount: bigint | null;
  blockNumber: bigint;
  transactionHash: Hash;
  logIndex: number;
}

export default function EscrowDetailPage() {
  const { net: appNet } = useNetwork();
  const params = useParams<{ escrowId: string }>();
  const search = useSearchParams();
  // Action links carry their chain, so they still work after you switch networks.
  const net = networkByChainId(Number(search.get("chain"))) ?? appNet;
  const appChain = net.chain;
  const escrowAddress = net.escrow;
  const hasExplorer = net.hasExplorer;
  const escrowId = params.escrowId;
  const validId = isHex(escrowId) && escrowId.length === 66;
  const rawTx = search.get("tx");
  const linkedTx = rawTx && isHash(rawTx) ? rawTx : undefined;

  const config = useConfig();
  const { address, isConnected, chainId } = useAccount();
  const onChain = isConnected && chainId === appChain.id;
  const token = useToken();
  const client = usePublicClient({ chainId: appChain.id }) as PublicClient | undefined;

  const [mode, setMode] = useState<Mode>("gasless");
  const [fundStep, setFundStep] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [action, setAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<Hash | null>(null);
  const [block, setBlock] = useState<bigint | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // The deadline countdown ticks without a refetch.
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const escrow = useReadContract({
    address: escrowAddress,
    abi: escrowAbi,
    functionName: "escrowOf",
    args: validId ? [escrowId as Hex] : undefined,
    chainId: appChain.id,
    query: { enabled: validId && Boolean(escrowAddress) },
  });

  const relay = useQuery({
    queryKey: ["relay-status", appChain.id],
    queryFn: async () => (await fetch(`/api/relay?chainId=${appChain.id}`)).json() as Promise<{ enabled: boolean; relayer: string | null }>,
  });
  const gaslessAvailable = relay.data?.enabled ?? false;
  useEffect(() => {
    if (relay.data) setMode(relay.data.enabled ? "gasless" : "standard");
  }, [relay.data]);

  const e = escrow.data;
  const exists = Boolean(e && e.client !== ZERO);
  const state = e ? Number(e.state) : -1;
  const isClient = Boolean(address && e && address.toLowerCase() === e.client.toLowerCase());
  const isFreelancer = Boolean(address && e && address.toLowerCase() === e.freelancer.toLowerCase());
  const deadlinePassed = Boolean(e && BigInt(e.deadline) * 1000n <= BigInt(nowMs));
  const busy = phase === "working";

  const history = useQuery({
    queryKey: ["escrow-history", appChain.id, escrowAddress, escrowId],
    enabled: Boolean(client && escrowAddress && validId),
    queryFn: async () => {
      const head = await client!.getBlockNumber();
      const from = net.deployBlock ?? 0n;
      const kinds = ["EscrowCreated", "Funded", "Released", "Refunded", "EscrowCancelled"] as const;
      const all: HistoryEvent[] = [];
      for (const kind of kinds) {
        const logs = await getLogsChunked(client!, {
          address: escrowAddress!,
          event: getAbiItem({ abi: escrowAbi, name: kind }) as AbiEvent,
          args: { escrowId: escrowId as Hex },
          fromBlock: from,
          toBlock: head,
        });
        for (const l of logs) {
          const args = l.args as { client?: string; freelancer?: string; amount?: bigint };
          all.push({
            kind,
            party: args.client ?? args.freelancer ?? "",
            amount: args.amount ?? null,
            blockNumber: l.blockNumber ?? 0n,
            transactionHash: l.transactionHash as Hash,
            logIndex: l.logIndex ?? 0,
          });
        }
      }
      all.sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? 1 : -1));
      return all;
    },
  });

  function resetAction() {
    setPhase("idle");
    setAction(null);
    setError(null);
    setTxHash(null);
    setBlock(null);
    setFundStep(0);
  }

  async function runAction(label: string, fn: () => Promise<Hash>) {
    setAction(label);
    setError(null);
    setPhase("working");
    setTxHash(null);
    setBlock(null);
    try {
      const hash = await fn();
      setTxHash(hash);
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: appChain.id });
      if (receipt.status !== "success") throw new Error("The transaction reverted on chain. Nothing changed.");
      setBlock(receipt.blockNumber);
      setPhase("done");
      void escrow.refetch();
      void history.refetch();
    } catch (err) {
      setError(explain(err));
      setPhase("error");
    }
  }

  async function fundGasless(): Promise<Hash> {
    if (!address || !escrowAddress || !token.address || !e) throw new Error("Connect your wallet first.");
    const nonce = await readContract(config, { address: escrowAddress, abi: escrowAbi, functionName: "authorizationNonce", args: [escrowId as Hex], chainId: appChain.id });
    const { validAfter, validBefore } = authorizationWindow(600);
    const signature = await signTypedData(config, {
      account: address,
      ...escrowTypedData(appChain.id, token.address, { from: address, to: escrowAddress, value: e.amount, validAfter, validBefore, nonce }),
    });
    setFundStep(1);
    const res = await fetch("/api/relay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chainId: appChain.id,
        escrowId,
        from: address,
        amount: e.amount.toString(),
        validAfter: validAfter.toString(),
        validBefore: validBefore.toString(),
        signature,
      }),
    });
    const data = (await res.json()) as { hash?: Hash; error?: string };
    if (!res.ok || !data.hash) throw new Error(data.error ?? "The relayer didn't accept the funding.");
    setFundStep(2);
    return data.hash;
  }

  async function fundStandard(): Promise<Hash> {
    if (!address || !escrowAddress || !token.address || !e) throw new Error("Connect your wallet first.");
    const allowance = await readContract(config, { address: token.address, abi: erc20Abi, functionName: "allowance", args: [address, escrowAddress], chainId: appChain.id });
    if (allowance < e.amount) {
      const approveHash = await writeContract(config, { address: token.address, abi: erc20Abi, functionName: "approve", args: [escrowAddress, e.amount], chainId: appChain.id });
      await waitForTransactionReceipt(config, { hash: approveHash, chainId: appChain.id });
    }
    setFundStep(1);
    const { request } = await simulateContract(config, { account: address, address: escrowAddress, abi: escrowAbi, functionName: "fund", args: [escrowId as Hex], chainId: appChain.id });
    const hash = await writeContract(config, request);
    setFundStep(2);
    return hash;
  }

  async function callEscrow(functionName: "approveAndRelease" | "cancel" | "claimRefund" | "cancelUnfunded"): Promise<Hash> {
    if (!address || !escrowAddress) throw new Error("Connect your wallet first.");
    const { request } = await simulateContract(config, { account: address, address: escrowAddress, abi: escrowAbi, functionName, args: [escrowId as Hex], chainId: appChain.id });
    return writeContract(config, request);
  }

  if (!validId) {
    return (
      <main className="shell">
        <h1>Escrow not found</h1>
        <p className="lede">That escrow id isn&apos;t valid. Escrow ids are 32-byte hex values (0x + 64 characters).</p>
      </main>
    );
  }

  const stateLabel = state >= 0 ? escrowStateLabel(state) : "—";
  const statePill = state === 2 ? "good" : state === 0 || state === 1 ? "warn" : "warn";

  return (
    <main className="shell">
      <div className="page-head">
        <div>
          <p className="eyebrow">Escrow · read from {appChain.name}</p>
          <h1>Escrow {escrowLabel(escrowId as Hex)}</h1>
          <p className="lede">{e?.description ? e.description : "No description was given for this escrow."}</p>
        </div>
        {exists && <span className={`status-pill ${statePill}`} style={{ alignSelf: "center" }}>{stateLabel}</span>}
      </div>

      {!escrowAddress ? (
        <div className="card empty">
          No Escrow configured for {net.label}. Set <code>NEXT_PUBLIC_ESCROW_{net.key.toUpperCase()}</code> in <code>web/.env.local</code>.
        </div>
      ) : escrow.isLoading ? (
        <p className="empty">Reading Escrow.escrowOf…</p>
      ) : escrow.isError || !exists ? (
        <div className="card stack">
          <span className="status-pill warn">Not found</span>
          <p style={{ color: "var(--text-muted)" }}>
            No escrow with this id exists on {appChain.name}
            {escrow.isError ? " (the read failed — the RPC may be busy)." : "."} Check the id, or{" "}
            <Link href="/escrow/new">create a new escrow</Link>.
          </p>
          {escrow.isError && (
            <button type="button" className="btn small" onClick={() => escrow.refetch()}>
              Try again
            </button>
          )}
        </div>
      ) : (
        e && (
          <>
            <div className="row">
              <section className="card stack" aria-label="Escrow details" style={{ flex: "1.2 1 380px" }}>
                <div className="receipt-amount">
                  {formatUnits(e.amount, token.decimals)} <small style={{ fontSize: "0.4em", color: "var(--text-muted)" }}>{token.symbol}</small>
                </div>
                <dl className="kv">
                  <dt>Escrow id</dt>
                  <dd className="mono" style={{ overflowWrap: "anywhere" }}>{escrowId}</dd>
                  <dt>Client</dt>
                  <dd>
                    {hasExplorer ? <a href={addressUrl(e.client)} target="_blank" rel="noreferrer">{e.client}</a> : e.client}
                    {isClient && " · you"}
                  </dd>
                  <dt>Freelancer</dt>
                  <dd>
                    {hasExplorer ? <a href={addressUrl(e.freelancer)} target="_blank" rel="noreferrer">{e.freelancer}</a> : e.freelancer}
                    {isFreelancer && " · you"}
                  </dd>
                  <dt>Deadline</dt>
                  <dd>
                    {formatDeadline(e.deadline)} ({deadlineIn(e.deadline, nowMs)})
                  </dd>
                  <dt>Created</dt>
                  <dd>{new Date(Number(e.createdAt) * 1000).toLocaleString()}</dd>
                  <dt>State</dt>
                  <dd>{stateLabel}</dd>
                  <dt>Escrow contract</dt>
                  <dd>{escrowAddress}</dd>
                  {linkedTx && (
                    <>
                      <dt>Linked transaction</dt>
                      <dd>{hasExplorer ? <a href={txUrl(linkedTx)} target="_blank" rel="noreferrer">{linkedTx}</a> : linkedTx}</dd>
                    </>
                  )}
                </dl>
              </section>

              <section className="card stack" aria-label="Actions" style={{ flex: "1 1 380px" }}>
                <h2>Actions</h2>
                {!isConnected && <p className="sub">Connect your wallet to act on this escrow.</p>}
                {isConnected && !onChain && <p className="sub">Switch to {appChain.name} to act on this escrow.</p>}

                {state === 0 && isClient && (
                  <>
                    <div className="modes" role="radiogroup" aria-label="Funding mode">
                      {(
                        [
                          { id: "gasless", title: "Gasless", tag: "EIP-3009", desc: gaslessAvailable ? "Sign once. A relayer submits it. You need no tQDAY." : "Off: set RELAYER_PRIVATE_KEY in web/.env.local to enable." },
                          { id: "standard", title: "Standard", tag: "approve + fund", desc: "Two wallet transactions. You pay gas in tQDAY." },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          role="radio"
                          className="mode"
                          aria-checked={mode === m.id}
                          disabled={busy || (m.id === "gasless" && !gaslessAvailable)}
                          onClick={() => { resetAction(); setMode(m.id); }}
                        >
                          <span className="mode-top">
                            {m.title}
                            <span className="tag">{m.tag}</span>
                          </span>
                          <span className="mode-desc">{m.desc}</span>
                        </button>
                      ))}
                    </div>

                    <ol className="steps">
                      {FUND_STEPS[mode].map((s, i) => {
                        const done = fundStep > i;
                        const active = busy && action === "Fund" && fundStep === i;
                        return (
                          <li key={s.title} className={`step ${done ? "done" : active ? "active" : ""}`}>
                            <div className="step-dot">{done ? <CheckIcon /> : i + 1}</div>
                            <div className="step-body">
                              <div className="step-top">
                                <span className="step-title">{s.title}</span>
                                <span className="step-state">{done ? "Done" : active ? "In progress…" : "Waiting"}</span>
                              </div>
                              <p className="step-who">{s.who}</p>
                            </div>
                          </li>
                        );
                      })}
                    </ol>

                    <button
                      type="button"
                      className="btn big block"
                      disabled={!onChain || busy}
                      onClick={() => { setFundStep(0); void runAction("Fund", mode === "gasless" ? fundGasless : fundStandard); }}
                    >
                      {busy && action === "Fund" ? "Check your wallet…" : mode === "gasless" ? `Sign & fund ${formatUnits(e.amount, token.decimals)} ${token.symbol}` : `Approve & fund ${formatUnits(e.amount, token.decimals)} ${token.symbol}`}
                    </button>
                    <p className="fine">
                      {mode === "gasless"
                        ? "The signature is valid for 10 minutes, for this exact amount, and only for this escrow."
                        : "The approval is for the exact escrow amount, never unlimited."}
                    </p>
                    <button
                      type="button"
                      className="btn secondary block"
                      disabled={!onChain || busy}
                      onClick={() => void runAction("Cancel unfunded", () => callEscrow("cancelUnfunded"))}
                    >
                      Cancel unfunded escrow
                    </button>
                  </>
                )}

                {state === 1 && isClient && (
                  <>
                    <p className="sub">
                      The {formatUnits(e.amount, token.decimals)} {token.symbol} is locked in the escrow. Release it to the freelancer when
                      the work is done, or cancel for a refund.
                    </p>
                    <button
                      type="button"
                      className="btn big block"
                      disabled={!onChain || busy}
                      onClick={() => void runAction("Release", () => callEscrow("approveAndRelease"))}
                    >
                      {busy && action === "Release" ? "Check your wallet…" : `Approve & release ${formatUnits(e.amount, token.decimals)} ${token.symbol}`}
                    </button>
                    <button
                      type="button"
                      className="btn secondary block"
                      disabled={!onChain || busy}
                      onClick={() => void runAction("Cancel", () => callEscrow("cancel"))}
                    >
                      {busy && action === "Cancel" ? "Check your wallet…" : "Cancel & refund me"}
                    </button>
                  </>
                )}

                {state === 1 && !isClient && (
                  <p className="sub">
                    This escrow is funded. Only the client can release or cancel it
                    {deadlinePassed ? " — but the deadline has passed, so anyone can claim the refund below." : "."}
                  </p>
                )}

                {state === 1 && deadlinePassed && (
                  <button
                    type="button"
                    className="btn big block"
                    disabled={!onChain || busy}
                    onClick={() => void runAction("Claim refund", () => callEscrow("claimRefund"))}
                  >
                    {busy && action === "Claim refund" ? "Check your wallet…" : "Claim refund to client"}
                  </button>
                )}

                {state === 0 && !isClient && isConnected && (
                  <p className="sub">This escrow is waiting to be funded. Only the client can fund or cancel it.</p>
                )}

                {state === 2 && (
                  <p className="sub">
                    Released — {formatUnits(e.amount, token.decimals)} {token.symbol} went to the freelancer. This escrow is finished.
                  </p>
                )}
                {state === 3 && <p className="sub">Refunded — {formatUnits(e.amount, token.decimals)} {token.symbol} went back to the client.</p>}
                {state === 4 && <p className="sub">Cancelled before funding. No funds ever moved.</p>}

                {error && (
                  <div className="notice bad" role="alert">
                    <strong>{action ?? "Action"} didn&apos;t go through</strong>
                    <span>{error}</span>
                  </div>
                )}

                {phase === "done" && txHash && (
                  <div className="notice good" role="status">
                    <div className="row-between">
                      <strong>
                        {action} done
                        {block !== null ? ` · confirmed in block ${block.toLocaleString("en-US")}` : ""}
                      </strong>
                      <span style={{ display: "flex", gap: 16 }}>
                        {hasExplorer && (
                          <a href={txUrl(txHash)} target="_blank" rel="noreferrer">
                            Explorer
                          </a>
                        )}
                        <Link href={`/receipts/${escrowId}?tx=${txHash}&chain=${appChain.id}`}>View receipt</Link>
                      </span>
                    </div>
                  </div>
                )}
              </section>
            </div>

            <section className="card stack" aria-label="History" style={{ marginTop: 24 }}>
              <h2>History</h2>
              {history.isLoading ? (
                <p className="empty">Reading escrow events…</p>
              ) : history.isError ? (
                <p className="empty">
                  Couldn&apos;t read events: {(history.error as Error).message}{" "}
                  <button type="button" className="btn small" onClick={() => history.refetch()}>
                    Try again
                  </button>
                </p>
              ) : !history.data || history.data.length === 0 ? (
                <p className="empty">No events found for this escrow in the scanned blocks.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Event</th>
                        <th>Party</th>
                        <th className="right">Amount</th>
                        <th className="right">Block</th>
                        <th>Links</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.data.map((h) => (
                        <tr key={`${h.transactionHash}-${h.logIndex}`}>
                          <td>{h.kind}</td>
                          <td className="mono">{h.party ? short(h.party) : "—"}</td>
                          <td className="right num">{h.amount !== null ? `${formatUnits(h.amount, token.decimals)} ${token.symbol}` : "—"}</td>
                          <td className="right num">{h.blockNumber.toString()}</td>
                          <td style={{ display: "flex", gap: 14 }}>
                            <Link href={`/receipts/${escrowId}?tx=${h.transactionHash}&chain=${appChain.id}`}>Receipt</Link>
                            {hasExplorer && (
                              <a href={txUrl(h.transactionHash)} target="_blank" rel="noreferrer">
                                Tx
                              </a>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )
      )}
    </main>
  );
}
