"use client";

import { escrowAbi, getLogsChunked, txUrl } from "@aevum-kit/aevum";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { formatUnits, getAbiItem, type AbiEvent, type Hash, type PublicClient } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { useToken } from "@/components/useToken";
import { useNetwork } from "@/lib/network";
import { escrowLabel, short } from "@/lib/escrow";

const WINDOWS = [
  { blocks: 1_000n, label: "Last 1k blocks" },
  { blocks: 5_000n, label: "Last 5k blocks" },
  { blocks: 20_000n, label: "Last 20k blocks" },
];

const EVENT_NAMES = ["EscrowCreated", "Funded", "Released", "Refunded", "EscrowCancelled"] as const;

interface ActivityRow {
  kind: string;
  escrowId: string;
  party: string;
  amount: bigint | null;
  blockNumber: bigint;
  transactionHash: Hash;
  logIndex: number;
}

export default function ActivityPage() {
  const { net } = useNetwork();
  const appChain = net.chain;
  const escrowAddress = net.escrow;
  const deployBlock = net.deployBlock;
  const hasExplorer = net.hasExplorer;
  const client = usePublicClient({ chainId: appChain.id }) as PublicClient | undefined;
  const { address } = useAccount();
  const token = useToken();
  const [windowSize, setWindowSize] = useState(5_000n);
  const [onlyMine, setOnlyMine] = useState(false);
  const [progress, setProgress] = useState(0);

  const logs = useQuery({
    queryKey: ["escrow-logs", appChain.id, escrowAddress, windowSize.toString()],
    enabled: Boolean(client && escrowAddress),
    queryFn: async () => {
      const head = await client!.getBlockNumber();
      let from = head > windowSize ? head - windowSize + 1n : 0n;
      if (deployBlock !== undefined && deployBlock > from) from = deployBlock;
      setProgress(0);
      const totalChunks = EVENT_NAMES.length;
      const all: ActivityRow[] = [];
      for (let i = 0; i < EVENT_NAMES.length; i++) {
        const kind = EVENT_NAMES[i];
        const result = await getLogsChunked(client!, {
          address: escrowAddress!,
          event: getAbiItem({ abi: escrowAbi, name: kind }) as AbiEvent,
          fromBlock: from,
          toBlock: head,
          onProgress: (done, total) => setProgress(Math.round(((i + Number((done * 100n) / (total || 1n)) / 100) / totalChunks) * 100)),
        });
        for (const l of result) {
          const args = l.args as { escrowId?: string; client?: string; freelancer?: string; amount?: bigint };
          all.push({
            kind,
            escrowId: args.escrowId ?? "",
            party: args.client ?? args.freelancer ?? "",
            amount: args.amount ?? null,
            blockNumber: l.blockNumber ?? 0n,
            transactionHash: l.transactionHash as Hash,
            logIndex: l.logIndex ?? 0,
          });
        }
      }
      setProgress(100);
      all.sort((a, b) => (a.blockNumber === b.blockNumber ? b.logIndex - a.logIndex : a.blockNumber < b.blockNumber ? 1 : -1));
      return { from, head, items: all };
    },
  });

  const items = logs.data?.items ?? [];
  const shown =
    onlyMine && address
      ? items.filter((l) => l.party.toLowerCase() === address.toLowerCase())
      : items;
  const total = shown.reduce((sum, l) => sum + (l.amount ?? 0n), 0n);

  return (
    <main className="shell">
      <div className="page-head">
        <div>
          <p className="eyebrow">Escrow · reading events</p>
          <h1>Escrow activity</h1>
          <p className="lede">
            Every Escrow event — <code>EscrowCreated</code>, <code>Funded</code>, <code>Released</code>, <code>Refunded</code>,{" "}
            <code>EscrowCancelled</code>. Aevum serves at most 1,000 blocks per <code>eth_getLogs</code> call, so the kit reads in chunks.
          </p>
        </div>
        {logs.data && (
          <div className="score">
            <span className="score-num">{shown.length}</span>
            <span className="fine">
              events · {formatUnits(total, token.decimals)} {token.symbol} moved
            </span>
          </div>
        )}
      </div>

      {!escrowAddress ? (
        <div className="card empty">
          No Escrow configured for {net.label}. Set <code>NEXT_PUBLIC_ESCROW_{net.key.toUpperCase()}</code> in <code>web/.env.local</code>.
        </div>
      ) : (
        <section className="card flush">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", padding: "16px 20px", borderBottom: "1px solid var(--line)" }}>
            {WINDOWS.map((w) => (
              <button
                key={w.label}
                type="button"
                className={`btn small ${windowSize === w.blocks ? "" : "secondary"}`}
                aria-pressed={windowSize === w.blocks}
                onClick={() => setWindowSize(w.blocks)}
              >
                {w.label}
              </button>
            ))}
            <label style={{ display: "inline-flex", gap: 8, alignItems: "center", marginLeft: "auto", fontSize: 14, color: "var(--text-muted)" }}>
              <input type="checkbox" checked={onlyMine} disabled={!address} onChange={(e) => setOnlyMine(e.target.checked)} />
              Only mine
            </label>
          </div>

          {logs.isFetching && (
            <div style={{ padding: "16px 20px" }} aria-live="polite">
              <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${progress}%` }} />
              </div>
              <p className="fine" style={{ marginTop: 8 }}>
                Scanning {windowSize.toLocaleString("en-US")} blocks, 1,000 at a time… {progress}%
              </p>
            </div>
          )}

          {logs.error && <p className="empty">Couldn&apos;t read events: {(logs.error as Error).message}</p>}

          {logs.data && shown.length === 0 && !logs.isFetching && (
            <p className="empty">
              No escrow events in blocks {logs.data.from.toString()}–{logs.data.head.toString()}.{" "}
              <Link href="/escrow/new">Create an escrow</Link>.
            </p>
          )}

          {logs.data && shown.length > 0 && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Escrow</th>
                    <th>Party</th>
                    <th className="right">Amount</th>
                    <th className="right">Block</th>
                    <th>Links</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((l) => (
                    <tr key={`${l.transactionHash}-${l.logIndex}`}>
                      <td>{l.kind}</td>
                      <td className="mono">{l.escrowId ? escrowLabel(l.escrowId as `0x${string}`) : "—"}</td>
                      <td className="mono">{l.party ? short(l.party) : "—"}</td>
                      <td className="right num">{l.amount !== null ? `${formatUnits(l.amount, token.decimals)} ${token.symbol}` : "—"}</td>
                      <td className="right num">{l.blockNumber.toString()}</td>
                      <td style={{ display: "flex", gap: 14 }}>
                        <Link href={`/escrow/${l.escrowId}`}>Escrow</Link>
                        <Link href={`/receipts/${l.escrowId}?tx=${l.transactionHash}&chain=${appChain.id}`}>Receipt</Link>
                        {hasExplorer && l.transactionHash && (
                          <a href={txUrl(l.transactionHash)} target="_blank" rel="noreferrer">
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
      )}
    </main>
  );
}
