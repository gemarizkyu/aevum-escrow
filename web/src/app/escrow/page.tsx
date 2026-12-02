"use client";

import { escrowAbi, getLogsChunked, txUrl } from "@aevum-kit/aevum";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatUnits, getAbiItem, isHex, type PublicClient } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { useToken } from "@/components/useToken";
import { useNetwork } from "@/lib/network";
import { escrowLabel, formatDeadline, short } from "@/lib/escrow";

const WINDOWS = [
  { blocks: 1_000n, label: "Last 1k blocks" },
  { blocks: 5_000n, label: "Last 5k blocks" },
  { blocks: 20_000n, label: "Last 20k blocks" },
];

export default function EscrowsPage() {
  const { net } = useNetwork();
  const appChain = net.chain;
  const escrowAddress = net.escrow;
  const deployBlock = net.deployBlock;
  const hasExplorer = net.hasExplorer;
  const client = usePublicClient({ chainId: appChain.id }) as PublicClient | undefined;
  const { address } = useAccount();
  const token = useToken();
  const router = useRouter();
  const [windowSize, setWindowSize] = useState(5_000n);
  const [onlyMine, setOnlyMine] = useState(false);
  const [progress, setProgress] = useState(0);
  const [lookup, setLookup] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);

  const logs = useQuery({
    queryKey: ["escrow-created-logs", appChain.id, escrowAddress, windowSize.toString()],
    enabled: Boolean(client && escrowAddress),
    queryFn: async () => {
      const head = await client!.getBlockNumber();
      let from = head > windowSize ? head - windowSize + 1n : 0n;
      if (deployBlock !== undefined && deployBlock > from) from = deployBlock;
      setProgress(0);
      const result = await getLogsChunked(client!, {
        address: escrowAddress!,
        event: getAbiItem({ abi: escrowAbi, name: "EscrowCreated" }),
        fromBlock: from,
        toBlock: head,
        onProgress: (done, total) => setProgress(total ? Number((done * 100n) / total) : 100),
      });
      return { from, head, items: [...result].reverse() };
    },
  });

  const items = logs.data?.items ?? [];
  const mine = onlyMine && address ? items.filter((l) => l.args.client?.toLowerCase() === address.toLowerCase() || l.args.freelancer?.toLowerCase() === address.toLowerCase()) : items;
  const total = mine.reduce((sum, l) => sum + (l.args.amount ?? 0n), 0n);

  function onLookup(e: FormEvent) {
    e.preventDefault();
    const id = lookup.trim();
    if (!isHex(id) || id.length !== 66) {
      setLookupError("Escrow ids are 0x + 64 hex characters.");
      return;
    }
    setLookupError(null);
    router.push(`/escrow/${id}`);
  }

  return (
    <main className="shell">
      <div className="page-head">
        <div>
          <p className="eyebrow">Escrows · reading events</p>
          <h1>Escrows</h1>
          <p className="lede">
            Every <code>EscrowCreated</code> event from your Escrow contract. Aevum serves at most 1,000 blocks per{" "}
            <code>eth_getLogs</code> call, so the kit reads in chunks.
          </p>
        </div>
        {logs.data && (
          <div className="score">
            <span className="score-num">{mine.length}</span>
            <span className="fine">
              escrows · {formatUnits(total, token.decimals)} {token.symbol}
            </span>
          </div>
        )}
      </div>

      <section className="card" style={{ marginBottom: 24 }}>
        <form onSubmit={onLookup} className="stack">
          <label className="field">
            <span>Look up an escrow by id</span>
            <div style={{ display: "flex", gap: 10 }}>
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="0x… (64 hex characters)"
                value={lookup}
                onChange={(e) => setLookup(e.target.value)}
                style={{ flex: 1 }}
              />
              <button type="submit" className="btn">
                Open
              </button>
            </div>
            {lookupError && <span className="field-error">{lookupError}</span>}
          </label>
        </form>
      </section>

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
              Only mine (client or freelancer)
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

          {logs.data && mine.length === 0 && !logs.isFetching && (
            <p className="empty">
              No escrows in blocks {logs.data.from.toString()}–{logs.data.head.toString()}.{" "}
              <Link href="/escrow/new">Create one</Link>.
            </p>
          )}

          {logs.data && mine.length > 0 && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Escrow</th>
                    <th>Client</th>
                    <th>Freelancer</th>
                    <th className="right">Amount</th>
                    <th>Deadline</th>
                    <th>Links</th>
                  </tr>
                </thead>
                <tbody>
                  {mine.map((l) => (
                    <tr key={`${l.transactionHash}-${l.logIndex}`}>
                      <td className="mono">{l.args.escrowId ? escrowLabel(l.args.escrowId) : "—"}</td>
                      <td className="mono">{short(l.args.client ?? "")}</td>
                      <td className="mono">{short(l.args.freelancer ?? "")}</td>
                      <td className="right num">
                        {formatUnits(l.args.amount ?? 0n, token.decimals)} {token.symbol}
                      </td>
                      <td className="num">{l.args.deadline !== undefined ? formatDeadline(l.args.deadline) : "—"}</td>
                      <td style={{ display: "flex", gap: 14 }}>
                        <Link href={`/escrow/${l.args.escrowId}`}>Open</Link>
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
