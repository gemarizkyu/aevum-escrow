"use client";

import { escrowAbi } from "@aevum-kit/aevum";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { isAddress, parseUnits, type Hash, type Hex } from "viem";
import { useAccount, useConfig } from "wagmi";
import { simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { CheckIcon } from "@/components/Icons";
import { useToken } from "@/components/useToken";
import { useNetwork } from "@/lib/network";
import { explain } from "@/lib/errors";
import { datetimeLocalToUnix, escrowLabel, newEscrowId, short } from "@/lib/escrow";

type Phase = "idle" | "working" | "done" | "error";

export default function NewEscrowPage() {
  const { net } = useNetwork();
  const appChain = net.chain;
  const escrowAddress = net.escrow;
  const config = useConfig();
  const router = useRouter();
  const { address, isConnected, chainId } = useAccount();
  const onChain = isConnected && chainId === appChain.id;
  const token = useToken();

  const [freelancer, setFreelancer] = useState("");
  const [amount, setAmount] = useState("10");
  const [deadline, setDeadline] = useState("");
  const [description, setDescription] = useState("");
  const [escrowId, setEscrowId] = useState<Hex | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<Hash | null>(null);
  const [block, setBlock] = useState<bigint | null>(null);

  const busy = phase === "working";
  const amountValid = /^\d+(\.\d{1,6})?$/.test(amount.trim()) && Number(amount) > 0;
  const deadlineUnix = deadline ? datetimeLocalToUnix(deadline) : 0;
  const deadlineValid = deadlineUnix > Math.floor(Date.now() / 1000);
  const freelancerValid = isAddress(freelancer.trim());
  const freelancerIsSelf = freelancerValid && address && freelancer.trim().toLowerCase() === address.toLowerCase();
  const formValid = freelancerValid && !freelancerIsSelf && amountValid && deadlineValid;

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!address || !escrowAddress || !formValid) return;
    const id = newEscrowId();
    setEscrowId(id);
    setError(null);
    setPhase("working");
    setTxHash(null);
    setBlock(null);
    try {
      const value = parseUnits(amount.trim(), token.decimals);
      // Simulate first: a revert shows up here with its reason, before the wallet asks for gas.
      const { request } = await simulateContract(config, {
        account: address,
        address: escrowAddress,
        abi: escrowAbi,
        functionName: "createEscrow",
        args: [id, freelancer.trim() as Hex, value, BigInt(deadlineUnix), description.trim()],
        chainId: appChain.id,
      });
      const hash = await writeContract(config, request);
      setTxHash(hash);
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: appChain.id });
      if (receipt.status !== "success") throw new Error("The transaction reverted on chain. No escrow was created.");
      setBlock(receipt.blockNumber);
      setPhase("done");
    } catch (err) {
      setError(explain(err));
      setPhase("error");
    }
  }

  const cta = (() => {
    if (!isConnected) return "Connect a wallet to create an escrow";
    if (!onChain) return "Switch network to create an escrow";
    if (!escrowAddress) return "Deploy Escrow first";
    if (busy) return "Check your wallet…";
    if (phase === "error") return "Try again";
    return "Create escrow";
  })();

  return (
    <main className="shell">
      <div className="page-head">
        <div>
          <p className="eyebrow">Escrow · create</p>
          <h1>New escrow</h1>
          <p className="lede">
            Lock {token.symbol} for a freelancer. You fund it after creating it, then release it when the work is done — or cancel for a
            refund. Nothing moves until you fund it.
          </p>
        </div>
      </div>

      <div className="row">
        <section className="card stack" aria-label="Create escrow" style={{ flex: "1.3 1 420px" }}>
          <form onSubmit={onCreate} className="stack">
            <label className="field">
              <span>Freelancer address</span>
              <input
                type="text"
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="0x…"
                value={freelancer}
                disabled={busy || phase === "done"}
                onChange={(e) => setFreelancer(e.target.value)}
              />
              {freelancer && !freelancerValid && <span className="field-error">That doesn&apos;t look like an address.</span>}
              {freelancerIsSelf && <span className="field-error">The freelancer can&apos;t be your own address.</span>}
            </label>

            <div className="row" style={{ gap: 16 }}>
              <label className="field" style={{ flex: "1 1 160px" }}>
                <span>Amount ({token.symbol})</span>
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="10.00"
                  value={amount}
                  disabled={busy || phase === "done"}
                  onChange={(e) => setAmount(e.target.value)}
                />
                {amount && !amountValid && <span className="field-error">Enter an amount above 0, up to 6 decimals.</span>}
              </label>
              <label className="field" style={{ flex: "1.4 1 220px" }}>
                <span>Deadline</span>
                <input
                  type="datetime-local"
                  value={deadline}
                  disabled={busy || phase === "done"}
                  onChange={(e) => setDeadline(e.target.value)}
                />
                {deadline && !deadlineValid && <span className="field-error">The deadline must be in the future.</span>}
              </label>
            </div>

            <label className="field">
              <span>Description (what the work is)</span>
              <textarea
                rows={3}
                placeholder="e.g. Landing page design — homepage + pricing, 2 revision rounds"
                value={description}
                disabled={busy || phase === "done"}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>

            <dl className="kv" style={{ fontSize: 13 }}>
              <dt>Escrow contract</dt>
              <dd>{escrowAddress ? short(escrowAddress) : "not deployed"}</dd>
              <dt>You are the client</dt>
              <dd>{address ? short(address) : "—"}</dd>
            </dl>

            {error && (
              <div className="notice bad" role="alert">
                <strong>Couldn&apos;t create the escrow</strong>
                <span>{error}</span>
              </div>
            )}

            {phase === "done" && escrowId && txHash && (
              <div className="notice good" role="status">
                <div className="row-between">
                  <strong>
                    Escrow {escrowLabel(escrowId)} created
                    {block !== null ? ` · confirmed in block ${block.toLocaleString("en-US")}` : ""}
                  </strong>
                  <Link href={`/escrow/${escrowId}?tx=${txHash}&chain=${appChain.id}`}>Open it to fund it</Link>
                </div>
              </div>
            )}

            <button type="submit" className="btn big block" disabled={!onChain || !escrowAddress || busy || !formValid}>
              {cta}
            </button>
            <p className="fine">
              Creating an escrow costs a little gas, but moves no tokens. You fund it on the next step — with an approval, or gaslessly by
              signing.
            </p>
          </form>
        </section>

        <section className="card stack" aria-label="How it works" style={{ flex: "1 1 340px" }}>
          <h2>How it works</h2>
          <ol className="steps">
            {[
              { title: "Create", who: "You set the freelancer, amount and deadline. No funds move yet." },
              { title: "Fund", who: "Approve + fund, or sign once and let the relayer fund it gaslessly." },
              { title: "Release or refund", who: "Release pays the freelancer exactly the escrowed amount. Cancel refunds you. After the deadline, anyone can trigger the refund." },
            ].map((s, i) => (
              <li key={s.title} className="step">
                <div className="step-dot">{i + 1}</div>
                <div className="step-body">
                  <div className="step-top">
                    <span className="step-title">{s.title}</span>
                  </div>
                  <p className="step-who">{s.who}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="fine">
            Every step emits an event, so the escrow&apos;s history is public and verifiable — see the{" "}
            <Link href="/activity">Activity</Link> page.
          </p>
          <button type="button" className="btn secondary block" onClick={() => router.push("/escrow")}>
            Browse escrows
          </button>
        </section>
      </div>
    </main>
  );
}
