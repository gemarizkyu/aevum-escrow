"use client";

import { addressUrl, escrowAbi, txUrl } from "@aevum-kit/aevum";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { formatUnits, isHash, isHex, parseEventLogs, type Hex } from "viem";
import { useReadContract, useTransactionReceipt } from "wagmi";
import { useToken } from "@/components/useToken";
import { networkByChainId } from "@/lib/env";
import { useNetwork } from "@/lib/network";
import { deadlineIn, escrowLabel, escrowStateLabel, formatDeadline } from "@/lib/escrow";

const ZERO = "0x0000000000000000000000000000000000000000";

const EVENT_NAMES = ["EscrowCreated", "Funded", "Released", "Refunded", "EscrowCancelled"] as const;

export default function ReceiptPage() {
  const { net: appNet } = useNetwork();
  const params = useParams<{ escrowId: string }>();
  const search = useSearchParams();
  // Receipt links carry their chain, so they still work after you switch networks.
  const net = networkByChainId(Number(search.get("chain"))) ?? appNet;
  const appChain = net.chain;
  const escrowAddress = net.escrow;
  const hasExplorer = net.hasExplorer;
  const escrowId = params.escrowId;
  const rawTx = search.get("tx");
  // Anything else in ?tx= is ignored, never shown: a receipt must not display text from the URL.
  const tx = rawTx && isHash(rawTx) ? rawTx : undefined;
  const validEscrow = isHex(escrowId) && escrowId.length === 66;
  const token = useToken();

  const escrow = useReadContract({
    address: escrowAddress,
    abi: escrowAbi,
    functionName: "escrowOf",
    args: validEscrow ? [escrowId as Hex] : undefined,
    chainId: appChain.id,
    query: { enabled: validEscrow && Boolean(escrowAddress) },
  });
  const receipt = useTransactionReceipt({ hash: tx, chainId: appChain.id, query: { enabled: Boolean(tx) } });

  if (!validEscrow) {
    return (
      <main className="shell">
        <h1>Receipt not found</h1>
        <p className="lede">That escrow id isn&apos;t valid. Escrow ids are 32-byte hex values (0x + 64 characters).</p>
      </main>
    );
  }

  const e = escrow.data;
  const exists = Boolean(e && e.client !== ZERO);
  const state = e ? Number(e.state) : -1;
  // Only show transaction details if that transaction really emitted an Escrow event for this escrow.
  const matchedEvent =
    receipt.data && escrowAddress
      ? EVENT_NAMES.map((name) => {
          const found = parseEventLogs({ abi: escrowAbi, logs: receipt.data!.logs, eventName: name }).find(
            (l) => l.address.toLowerCase() === escrowAddress.toLowerCase() && l.args.escrowId.toLowerCase() === escrowId.toLowerCase(),
          );
          return found ? name : undefined;
        }).find(Boolean)
      : undefined;
  const txMatches = Boolean(matchedEvent);

  return (
    <main className="shell" style={{ maxWidth: 760 }}>
      <div>
        <p className="eyebrow">Receipt · read from {appChain.name}</p>
        <h1>Escrow {escrowLabel(escrowId as Hex)}</h1>
      </div>

      <section className="card stack">
        {!escrowAddress ? (
          <div className="stack">
            <span className="status-pill warn">Can&apos;t check</span>
            <p style={{ color: "var(--text-muted)" }}>No Escrow is configured for {appChain.name} in this app.</p>
          </div>
        ) : escrow.isLoading ? (
          <p className="empty">Reading Escrow.escrowOf…</p>
        ) : escrow.isError ? (
          <div className="stack">
            <span className="status-pill warn">Can&apos;t check</span>
            <p style={{ color: "var(--text-muted)" }}>
              Couldn&apos;t read the escrow from {appChain.name}. The RPC may be busy.{" "}
              <button type="button" className="btn small" onClick={() => escrow.refetch()}>
                Try again
              </button>
            </p>
          </div>
        ) : !exists ? (
          <div className="stack">
            <span className="status-pill warn">Not found</span>
            <p style={{ color: "var(--text-muted)" }}>
              No escrow with this id exists on {appChain.name}. If you just created it, wait a few seconds and refresh.
            </p>
          </div>
        ) : (
          e && (
            <>
              <div className="check-top" style={{ alignItems: "center" }}>
                <span className={`status-pill ${state === 2 ? "good" : "warn"}`}>{escrowStateLabel(state)}</span>
                <span className="fine">Created {new Date(Number(e.createdAt) * 1000).toLocaleString()}</span>
              </div>
              <div className="receipt-amount">
                {formatUnits(e.amount, token.decimals)} <small style={{ fontSize: "0.4em", color: "var(--text-muted)" }}>{token.symbol}</small>
              </div>
              {e.description && <p style={{ color: "var(--text-2)" }}>{e.description}</p>}
              <dl className="kv">
                <dt>Escrow id</dt>
                <dd style={{ overflowWrap: "anywhere" }}>{escrowId}</dd>
                <dt>Client</dt>
                <dd>{hasExplorer ? <a href={addressUrl(e.client)} target="_blank" rel="noreferrer">{e.client}</a> : e.client}</dd>
                <dt>Freelancer</dt>
                <dd>{hasExplorer ? <a href={addressUrl(e.freelancer)} target="_blank" rel="noreferrer">{e.freelancer}</a> : e.freelancer}</dd>
                <dt>Deadline</dt>
                <dd>
                  {formatDeadline(e.deadline)} ({deadlineIn(e.deadline)})
                </dd>
                <dt>Escrow contract</dt>
                <dd>{escrowAddress}</dd>
                {txMatches && receipt.data && (
                  <>
                    <dt>Event in this transaction</dt>
                    <dd>{matchedEvent}</dd>
                    <dt>Block</dt>
                    <dd>{receipt.data.blockNumber.toString()}</dd>
                    <dt>Gas used</dt>
                    <dd>{receipt.data.gasUsed.toString()}</dd>
                    <dt>Submitted by</dt>
                    <dd>{receipt.data.from}</dd>
                    <dt>Transaction</dt>
                    <dd>{hasExplorer ? <a href={txUrl(tx!)} target="_blank" rel="noreferrer">{tx}</a> : tx}</dd>
                  </>
                )}
              </dl>
              {tx && receipt.data && !txMatches && (
                <p className="fine">The transaction in this link isn&apos;t an event for this escrow, so it isn&apos;t shown.</p>
              )}
              {txMatches && receipt.data && e && receipt.data.from.toLowerCase() !== e.client.toLowerCase() && matchedEvent === "Funded" && (
                <p className="fine">The client didn&apos;t send this transaction: a relayer submitted the client&apos;s signature (gasless mode).</p>
              )}
            </>
          )
        )}
      </section>

      <p className="fine">
        This page trusts nothing but the chain: it calls <code>Escrow.escrowOf(escrowId)</code> and checks the on-chain events. Your
        backend should do the same before it treats an escrow as funded or released.{" "}
        <Link href="/escrow/new">New escrow</Link> · <Link href={`/escrow/${escrowId}`}>Escrow details</Link>
      </p>
    </main>
  );
}
